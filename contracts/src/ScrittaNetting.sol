// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, ebool, euint64} from "@fhevm/solidity/lib/FHE.sol";

/// @title ScrittaNetting
/// @notice Reusable confidential multilateral clearing for N mutually untrusting parties.
///
/// A Book holds one entry per pair of parties. Each entry carries two encrypted amounts, one for
/// each direction, so neither the size nor the direction of a debt is visible. A pair that owes
/// nothing in one direction, or in both, submits an encrypted zero that looks like any amount.
///
/// An entry counts only after both sides submitted the same two encrypted amounts. Netting then
/// runs on ciphertext and yields, per party, an encrypted net payable and an encrypted net
/// receivable, plus encrypted totals.
///
/// The library never makes an amount publicly decryptable. The only value it exposes is one
/// "the two sides agree" bit per answered entry, so a mismatch can be refused in the open.
///
/// Importing contracts own access control, deadlines and settlement. Every function is internal,
/// so the library is compiled into the importing contract and FHE permissions belong to it.
library ScrittaNetting {
    enum EntryStatus {
        None,
        Proposed, // one side submitted its two encrypted amounts
        AwaitingMatch, // both sides submitted, the match bit waits for its KMS proof
        Confirmed, // both sides agree, the entry counts in netting
        Refused // never counts
    }

    struct Entry {
        uint8 low; // the participant of the pair with the smaller index
        uint8 high; // the other participant
        uint8 proposer; // participant index
        EntryStatus status;
        euint64 lowOwes; // what low owes high
        euint64 highOwes; // what high owes low
        ebool matched;
    }

    struct Book {
        address[] participants;
        mapping(address => uint256) position; // index + 1, 0 means not a participant
        Entry[] entries;
        mapping(uint256 => uint256) liveEntry; // (low << 8 | high) => entry id + 1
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

    /// @dev Upper bound for one amount. At most 190 pairs can be confirmed, with 2 amounts each, and
    /// 380 * 2^55 < 2^64, so no encrypted sum can wrap. Without this bound two colluding parties
    /// could wrap a total and create receivables that nobody pays.
    uint64 internal constant MAX_OBLIGATION = uint64(1) << 55;

    error BookClosed();
    error BookNotClosed();
    error BookFull();
    error AlreadyParticipant(address account);
    error NotParticipant(address account);
    error SelfPair(address account);
    error DuplicatePair(address first, address second);
    error TooManyProposals(address account);
    error UnknownEntry(uint256 id);
    error NotPartyToEntry(uint256 id, address account);
    error OnlyCounterpartyCanConfirm(uint256 id, address account);
    error EntryNotOpen(uint256 id, EntryStatus status);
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

    /// @notice One side records both directions of a pair. The entry does not count until confirmed.
    /// @param iOwe encrypted amount the proposer owes the counterparty, zero if none
    /// @param theyOwe encrypted amount the counterparty owes the proposer, zero if none
    /// @dev Both parties of the pair may decrypt the proposed amounts. Nobody else may.
    function propose(Book storage book, address proposer, address counterparty, euint64 iOwe, euint64 theyOwe)
        internal
        returns (uint256 id)
    {
        if (book.closed) revert BookClosed();
        if (proposer == counterparty) revert SelfPair(proposer);
        uint256 p = indexOf(book, proposer);
        uint256 c = indexOf(book, counterparty);
        (uint256 low, uint256 high) = p < c ? (p, c) : (c, p);
        uint256 key = (low << 8) | high;
        if (book.liveEntry[key] != 0) revert DuplicatePair(proposer, counterparty);
        if (++book.proposals[p] > MAX_PROPOSALS_PER_PARTICIPANT) revert TooManyProposals(proposer);

        id = book.entries.length;
        book.liveEntry[key] = id + 1;
        (euint64 lowOwes, euint64 highOwes) = p == low ? (iOwe, theyOwe) : (theyOwe, iOwe);
        book.entries.push(
            // forge-lint: disable-next-line(unsafe-typecast)
            Entry(uint8(low), uint8(high), uint8(p), EntryStatus.Proposed, lowOwes, highOwes, ebool.wrap(0))
        );
        _grantPair(lowOwes, proposer, counterparty);
        _grantPair(highOwes, proposer, counterparty);
    }

    /// @notice The other side submits its own two encrypted amounts for the same pair.
    /// @dev Each stored amount becomes select(match, amount, 0), so a mismatch is worth zero even
    /// before the match bit is opened. One bit covers both directions, so a refusal does not say
    /// which direction was disputed. Only that bit becomes publicly decryptable.
    function confirm(Book storage book, uint256 id, address confirmer, euint64 iOwe, euint64 theyOwe)
        internal
        returns (ebool matched)
    {
        if (book.closed) revert BookClosed();
        Entry storage entry = _entry(book, id);
        if (entry.status != EntryStatus.Proposed) revert EntryNotOpen(id, entry.status);
        uint256 who = indexOf(book, confirmer);
        if (who != entry.low && who != entry.high) revert NotPartyToEntry(id, confirmer);
        if (who == entry.proposer) revert OnlyCounterpartyCanConfirm(id, confirmer);

        (euint64 low, euint64 high) = who == entry.low ? (iOwe, theyOwe) : (theyOwe, iOwe);
        euint64 lowOwes = entry.lowOwes;
        euint64 highOwes = entry.highOwes;
        matched = FHE.and(_agrees(lowOwes, low), _agrees(highOwes, high));
        euint64 zero = FHE.asEuint64(0);
        lowOwes = FHE.select(matched, lowOwes, zero);
        highOwes = FHE.select(matched, highOwes, zero);

        entry.status = EntryStatus.AwaitingMatch;
        entry.lowOwes = lowOwes;
        entry.highOwes = highOwes;
        entry.matched = matched;

        address first = book.participants[entry.low];
        address second = book.participants[entry.high];
        _grantPair(lowOwes, first, second);
        _grantPair(highOwes, first, second);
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

    /// @notice Either side ends an unconfirmed entry. The pair can then be proposed again.
    function reject(Book storage book, uint256 id, address caller) internal returns (bool byProposer) {
        if (book.closed) revert BookClosed();
        Entry storage entry = _entry(book, id);
        if (entry.status != EntryStatus.Proposed) revert EntryNotOpen(id, entry.status);
        uint256 who = indexOf(book, caller);
        if (who != entry.low && who != entry.high) revert NotPartyToEntry(id, caller);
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
                _accumulate(book.payables, entry.low, entry.lowOwes);
                _accumulate(book.receivables, entry.high, entry.lowOwes);
                _accumulate(book.payables, entry.high, entry.highOwes);
                _accumulate(book.receivables, entry.low, entry.highOwes);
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

    /// @notice One encrypted bit: the net payable of a party is at most `cap`. Says nothing else.
    /// @dev The importing contract decides who may ask and whether the bit is ever opened.
    function netAtMost(Book storage book, uint256 index, uint64 cap) internal returns (ebool holds) {
        if (!book.netted) revert NotNetted();
        holds = FHE.le(book.netPayables[index], cap);
        FHE.allowThis(holds);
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

    function _agrees(euint64 proposed, euint64 answered) private returns (ebool) {
        return FHE.and(FHE.eq(proposed, answered), FHE.le(proposed, MAX_OBLIGATION));
    }

    function _grantPair(euint64 value, address first, address second) private {
        FHE.allowThis(value);
        FHE.allow(value, first);
        FHE.allow(value, second);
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
        delete book.liveEntry[(uint256(entry.low) << 8) | entry.high];
    }

    function _entry(Book storage book, uint256 id) private view returns (Entry storage) {
        if (id >= book.entries.length) revert UnknownEntry(id);
        return book.entries[id];
    }
}
