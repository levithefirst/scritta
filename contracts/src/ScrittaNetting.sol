// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, ebool, euint64} from "@fhevm/solidity/lib/FHE.sol";

/// @title ScrittaNetting
/// @notice Reusable confidential multilateral clearing for N mutually untrusting parties.
///
/// A Book holds bilateral obligations whose amounts are encrypted. Each entry counts only after
/// both sides submitted the same encrypted amount. Netting then runs on ciphertext and yields,
/// per party, an encrypted net payable and an encrypted net receivable, plus encrypted totals.
///
/// The library never makes an amount publicly decryptable. The only value it exposes is one
/// "the two sides agree" bit per confirmed entry, so a mismatch can be refused in the open.
///
/// Importing contracts own access control, deadlines and settlement. Every function is internal,
/// so the library is compiled into the importing contract and FHE permissions belong to it.
library ScrittaNetting {
    enum EntryStatus {
        None,
        Proposed, // one side submitted an encrypted amount
        AwaitingMatch, // both sides submitted, the match bit waits for its KMS proof
        Confirmed, // both sides agree, the entry counts in netting
        Refused // never counts
    }

    struct Entry {
        uint8 debtor; // participant index
        uint8 creditor; // participant index
        uint8 proposer; // participant index
        EntryStatus status;
        euint64 amount;
        ebool matched;
    }

    struct Book {
        address[] participants;
        mapping(address => uint256) position; // index + 1, 0 means not a participant
        Entry[] entries;
        mapping(uint256 => uint256) liveEntry; // (debtor << 8 | creditor) => entry id + 1
        mapping(uint256 => uint256) proposals; // participant index => proposals made
        mapping(uint256 => euint64) payables;
        mapping(uint256 => euint64) receivables;
        mapping(uint256 => euint64) netPayables;
        mapping(uint256 => euint64) netReceivables;
        euint64 gross;
        euint64 cancelled;
        euint64 net;
        uint32 entryCursor;
        uint32 partyCursor;
        uint32 confirmedCount;
        bool closed;
        bool netted;
    }

    uint256 internal constant MAX_PARTICIPANTS = 20;
    uint256 internal constant MAX_PROPOSALS_PER_PARTICIPANT = 64;

    /// @dev Upper bound for one obligation. At most 20 * 19 = 380 entries can be confirmed, and
    /// 380 * 2^55 < 2^64, so no encrypted sum can wrap. Without this bound two colluding parties
    /// could wrap a total and create receivables that nobody pays.
    uint64 internal constant MAX_OBLIGATION = uint64(1) << 55;

    error BookClosed();
    error BookNotClosed();
    error BookFull();
    error AlreadyParticipant(address account);
    error NotParticipant(address account);
    error SelfObligation(address account);
    error DuplicateObligation(address debtor, address creditor);
    error TooManyProposals(address account);
    error UnknownObligation(uint256 id);
    error NotPartyToObligation(uint256 id, address account);
    error OnlyCounterpartyCanConfirm(uint256 id, address account);
    error ObligationNotOpen(uint256 id, EntryStatus status);
    error MatchNotPending(uint256 id, EntryStatus status);
    error MatchUnresolved(uint256 id);
    error LengthMismatch();
    error AlreadyNetted();
    error NotNetted();

    // ------------------------------------------------------------------ participants

    function addParticipant(Book storage book, address account) internal returns (uint256 index) {
        if (book.closed) revert BookClosed();
        if (book.position[account] != 0) revert AlreadyParticipant(account);
        index = book.participants.length;
        if (index >= MAX_PARTICIPANTS) revert BookFull();
        book.participants.push(account);
        book.position[account] = index + 1;
    }

    function indexOf(Book storage book, address account) internal view returns (uint256) {
        uint256 position = book.position[account];
        if (position == 0) revert NotParticipant(account);
        return position - 1;
    }

    // ------------------------------------------------------------------ dual-sign entries

    /// @notice One side records an encrypted obligation. It does not count until confirmed.
    /// @dev Both named parties may decrypt the proposed amount. Nobody else may.
    function propose(Book storage book, address proposer, address debtor, address creditor, euint64 amount)
        internal
        returns (uint256 id)
    {
        if (book.closed) revert BookClosed();
        if (debtor == creditor) revert SelfObligation(debtor);
        uint256 d = indexOf(book, debtor);
        uint256 c = indexOf(book, creditor);
        uint256 p = indexOf(book, proposer);
        id = book.entries.length;
        if (p != d && p != c) revert NotPartyToObligation(id, proposer);
        uint256 key = (d << 8) | c;
        if (book.liveEntry[key] != 0) revert DuplicateObligation(debtor, creditor);
        if (++book.proposals[p] > MAX_PROPOSALS_PER_PARTICIPANT) revert TooManyProposals(proposer);

        book.liveEntry[key] = id + 1;
        // forge-lint: disable-next-line(unsafe-typecast)
        book.entries.push(Entry(uint8(d), uint8(c), uint8(p), EntryStatus.Proposed, amount, ebool.wrap(0)));

        FHE.allowThis(amount);
        FHE.allow(amount, debtor);
        FHE.allow(amount, creditor);
    }

    /// @notice The other side submits its own encrypted amount for the same obligation.
    /// @dev The stored amount becomes select(match, amount, 0), so a mismatch is worth zero even
    /// before the match bit is opened. Only the match bit becomes publicly decryptable.
    function confirm(Book storage book, uint256 id, address confirmer, euint64 counterAmount)
        internal
        returns (ebool matched)
    {
        if (book.closed) revert BookClosed();
        Entry storage entry = _entry(book, id);
        if (entry.status != EntryStatus.Proposed) revert ObligationNotOpen(id, entry.status);
        uint256 who = indexOf(book, confirmer);
        if (who != entry.debtor && who != entry.creditor) revert NotPartyToObligation(id, confirmer);
        if (who == entry.proposer) revert OnlyCounterpartyCanConfirm(id, confirmer);

        euint64 proposed = entry.amount;
        matched = FHE.and(FHE.eq(proposed, counterAmount), FHE.le(proposed, MAX_OBLIGATION));
        euint64 effective = FHE.select(matched, proposed, FHE.asEuint64(0));

        entry.status = EntryStatus.AwaitingMatch;
        entry.amount = effective;
        entry.matched = matched;

        FHE.allowThis(effective);
        FHE.allow(effective, book.participants[entry.debtor]);
        FHE.allow(effective, book.participants[entry.creditor]);
        FHE.allowThis(matched);
        FHE.makePubliclyDecryptable(matched);
    }

    /// @notice Opens match bits with one KMS proof. Agreeing entries become Confirmed, the others
    /// Refused. Anyone may call, because the KMS signatures are what is trusted.
    function resolveMatches(Book storage book, uint256[] memory ids, bool[] memory results, bytes memory proof)
        internal
    {
        uint256 n = ids.length;
        if (n == 0 || n != results.length) revert LengthMismatch();
        bytes32[] memory handles = new bytes32[](n);
        for (uint256 i; i < n; ++i) {
            Entry storage entry = _entry(book, ids[i]);
            if (entry.status != EntryStatus.AwaitingMatch) revert MatchNotPending(ids[i], entry.status);
            handles[i] = ebool.unwrap(entry.matched);
            if (results[i]) {
                entry.status = EntryStatus.Confirmed;
                ++book.confirmedCount;
            } else {
                _refuse(book, entry);
            }
        }
        // encodePacked pads each array element to 32 bytes, which equals abi.encode(bool, bool, ...).
        FHE.checkSignatures(handles, abi.encodePacked(results), proof);
    }

    /// @notice Either side ends an unconfirmed obligation. The pair can then be proposed again.
    function reject(Book storage book, uint256 id, address caller) internal returns (bool byProposer) {
        if (book.closed) revert BookClosed();
        Entry storage entry = _entry(book, id);
        if (entry.status != EntryStatus.Proposed) revert ObligationNotOpen(id, entry.status);
        uint256 who = indexOf(book, caller);
        if (who != entry.debtor && who != entry.creditor) revert NotPartyToObligation(id, caller);
        byProposer = who == entry.proposer;
        _refuse(book, entry);
    }

    // ------------------------------------------------------------------ netting

    function close(Book storage book) internal {
        if (book.closed) revert BookClosed();
        book.closed = true;
    }

    /// @notice Runs up to `maxSteps` units of encrypted netting and can be called again to resume.
    /// One unit is one entry or one participant. Batching keeps each transaction under the HCU caps.
    /// @return refused ids of entries refused in this batch because the other side never confirmed
    /// @return refusedCount how many leading items of `refused` are set
    function step(Book storage book, uint256 maxSteps)
        internal
        returns (uint256[] memory refused, uint256 refusedCount)
    {
        if (!book.closed) revert BookNotClosed();
        if (book.netted) revert AlreadyNetted();

        uint256 cursor = book.entryCursor;
        uint256 total = book.entries.length;
        uint256 batch = total - cursor < maxSteps ? total - cursor : maxSteps;
        refused = new uint256[](batch);
        for (uint256 end = cursor + batch; cursor < end; ++cursor) {
            Entry storage entry = book.entries[cursor];
            if (entry.status == EntryStatus.Confirmed) {
                _accumulate(book.payables, entry.debtor, entry.amount);
                _accumulate(book.receivables, entry.creditor, entry.amount);
            } else if (entry.status == EntryStatus.Proposed) {
                _refuse(book, entry);
                refused[refusedCount++] = cursor;
            } else if (entry.status == EntryStatus.AwaitingMatch) {
                revert MatchUnresolved(cursor);
            }
        }
        // forge-lint: disable-next-line(unsafe-typecast)
        book.entryCursor = uint32(cursor);
        if (cursor == total) _stepParties(book, maxSteps - batch);
    }

    /// @notice Encrypted direction and size of one position, from its payables and receivables.
    function netPosition(euint64 payables, euint64 receivables)
        internal
        returns (euint64 netPayable, euint64 netReceivable)
    {
        euint64 zero = FHE.asEuint64(0);
        ebool owes = FHE.lt(receivables, payables);
        netPayable = FHE.select(owes, FHE.sub(payables, receivables), zero);
        netReceivable = FHE.select(owes, zero, FHE.sub(receivables, payables));
    }

    // ------------------------------------------------------------------ views

    function entryAt(Book storage book, uint256 id) internal view returns (Entry memory) {
        return _entry(book, id);
    }

    // ------------------------------------------------------------------ private

    function _stepParties(Book storage book, uint256 maxSteps) private {
        uint256 i = book.partyCursor;
        uint256 count = book.participants.length;
        euint64 gross = book.gross;
        euint64 net = book.net;
        for (; i < count && maxSteps != 0; (++i, --maxSteps)) {
            address account = book.participants[i];
            euint64 payables = _orZero(book.payables[i]);
            euint64 receivables = _orZero(book.receivables[i]);
            (euint64 netPayable, euint64 netReceivable) = netPosition(payables, receivables);

            book.payables[i] = payables;
            book.receivables[i] = receivables;
            book.netPayables[i] = netPayable;
            book.netReceivables[i] = netReceivable;
            _grant(payables, account);
            _grant(receivables, account);
            _grant(netPayable, account);
            _grant(netReceivable, account);

            gross = FHE.add(gross, payables);
            net = FHE.add(net, netPayable);
        }
        // forge-lint: disable-next-line(unsafe-typecast)
        book.partyCursor = uint32(i);
        if (euint64.unwrap(gross) != 0) {
            FHE.allowThis(gross);
            FHE.allowThis(net);
        }
        book.gross = gross;
        book.net = net;
        if (i == count) {
            euint64 cancelled = FHE.sub(gross, net);
            FHE.allowThis(cancelled);
            book.cancelled = cancelled;
            book.netted = true;
        }
    }

    function _accumulate(mapping(uint256 => euint64) storage sums, uint256 index, euint64 amount) private {
        euint64 sum = sums[index];
        sum = euint64.unwrap(sum) == 0 ? amount : FHE.add(sum, amount);
        FHE.allowThis(sum);
        sums[index] = sum;
    }

    function _orZero(euint64 value) private returns (euint64) {
        return euint64.unwrap(value) == 0 ? FHE.asEuint64(0) : value;
    }

    function _grant(euint64 value, address account) private {
        FHE.allowThis(value);
        FHE.allow(value, account);
    }

    function _refuse(Book storage book, Entry storage entry) private {
        entry.status = EntryStatus.Refused;
        delete book.liveEntry[(uint256(entry.debtor) << 8) | entry.creditor];
    }

    function _entry(Book storage book, uint256 id) private view returns (Entry storage) {
        if (id >= book.entries.length) revert UnknownObligation(id);
        return book.entries[id];
    }
}
