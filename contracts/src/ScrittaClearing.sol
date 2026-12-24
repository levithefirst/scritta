// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, ebool, euint64, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaBscConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {IERC7984Minimal} from "./interfaces/IERC7984Minimal.sol";
import {ScrittaNetting} from "./ScrittaNetting.sol";

/// @title ScrittaClearing
/// @notice Confidential clearing cycles settled in an ERC-7984 token (cUSDC on BSC Testnet).
///
/// Lifecycle: open, join, submit and confirm pair entries, close, net, fund, settle, receipt.
///
/// Funding rule: settlement is all or nothing. One encrypted bit says whether every net debtor
/// deposited enough. If it is false the whole cycle is refused and everyone takes back their own
/// deposit. The bit does not say who was short or by how much.
///
/// Closing rule: nobody can cut submissions short. Before the submit deadline the books close only
/// when every invited company has joined and signalled that it is ready.
///
/// There is no owner and no upgrade path. Every step after opening can be run by someone other
/// than the cycle operator once its deadline has passed.
contract ScrittaClearing is ZamaBscConfig {
    using ScrittaNetting for ScrittaNetting.Book;

    enum Phase {
        None,
        Open, // joining, submitting and confirming
        Netting, // submissions closed, encrypted netting in progress
        Funding, // nets are known to their owners, debtors top up
        FundingCheck, // the "everyone is funded" bit waits for its KMS proof
        Settling, // funded, payouts in progress
        Settled,
        Refused, // underfunded, deposits can be withdrawn
        Expired // timed out, deposits can be withdrawn
    }

    enum RefusalReason {
        NeverConfirmed,
        AmountMismatch,
        RejectedByCounterparty,
        WithdrawnByProposer
    }

    struct Cycle {
        address operator;
        Phase phase;
        uint40 submitDeadline;
        uint40 fundDeadline;
        uint40 exitTime;
        uint8 paidCount;
        bool totalsVerified;
        bool revealTotals;
        uint8 invitedCount;
        uint8 readyCount;
        uint48 openedBlock; // lets anyone find the cycle's events without an indexer
        uint48 receiptBlock; // the last block with events of a settled cycle
        ebool funded;
        uint64 grossTotal; // set only by a KMS proof after settlement
        uint64 cancelledTotal;
        uint64 netTotal;
        mapping(address => bool) invited;
        mapping(address => bool) ready;
        mapping(address => euint64) deposits;
        mapping(address => bool) paid;
    }

    /// @dev With 3 companies, one of them could subtract its own numbers from the public totals and
    /// learn what the other two owe. See `revealTotals` for the same attack by two of 4 companies.
    uint256 public constant MIN_PARTICIPANTS = 4;
    uint256 public constant MAX_PARTICIPANTS = ScrittaNetting.MAX_PARTICIPANTS;
    uint40 public constant MAX_WINDOW = 30 days;

    IERC7984Minimal public immutable token;
    uint256 public cycleCount;
    /// @notice Public run record.
    uint256 public settledCycles;
    uint256 public refusedEntries;

    mapping(uint256 => Cycle) private _cycles;
    mapping(uint256 => ScrittaNetting.Book) private _books;

    // Scritta events carry ids, addresses and encrypted handles. They never carry an amount.
    event CycleOpened(uint256 indexed cycleId, address indexed operator, address[] invited, bool revealTotals);
    event ParticipantJoined(uint256 indexed cycleId, address indexed participant);
    event PairProposed(
        uint256 indexed cycleId,
        uint256 indexed entryId,
        address indexed proposer,
        address counterparty
    );
    event PairAnswered(
        uint256 indexed cycleId, uint256 indexed entryId, address indexed confirmer, ebool matched
    );
    event PairConfirmed(uint256 indexed cycleId, uint256 indexed entryId);
    event PairRefused(uint256 indexed cycleId, uint256 indexed entryId, RefusalReason reason);
    event ParticipantReady(uint256 indexed cycleId, address indexed participant);
    event SubmissionsClosed(uint256 indexed cycleId);
    event NettingAdvanced(uint256 indexed cycleId, uint256 entriesDone, uint256 participantsDone);
    event NettingCompleted(uint256 indexed cycleId, euint64 gross, euint64 cancelled, euint64 net);
    event Deposited(uint256 indexed cycleId, address indexed participant, euint64 amount);
    event FundingCheckRequested(uint256 indexed cycleId, ebool funded);
    event CycleFunded(uint256 indexed cycleId);
    event CycleRefused(uint256 indexed cycleId);
    event ParticipantSettled(uint256 indexed cycleId, address indexed participant, euint64 amount);
    event CycleSettled(uint256 indexed cycleId, euint64 gross, euint64 cancelled, euint64 net);
    event ReceiptVerified(uint256 indexed cycleId);
    event CycleExpired(uint256 indexed cycleId);
    event DepositWithdrawn(uint256 indexed cycleId, address indexed participant, euint64 amount);
    event AuditorViewGranted(uint256 indexed cycleId, address indexed participant, address indexed auditor);

    error WrongPhase(uint256 cycleId, Phase current);
    error TestnetOnly(uint256 chainId);
    error InvalidWindow();
    error InvalidParticipantCount(uint256 count);
    error DuplicateInvite(address account);
    error NotInvited(uint256 cycleId, address account);
    error DeadlinePassed(uint256 cycleId);
    error TooEarly(uint256 cycleId, uint256 availableAt);
    error DepositMissing(uint256 cycleId, address account);
    error NothingToWithdraw(uint256 cycleId, address account);
    error ReceiptAlreadyVerified(uint256 cycleId);
    error TotalsSealed(uint256 cycleId);
    error AlreadyReady(uint256 cycleId, address account);
    error InvalidAuditor();

    /// @dev Testnet only by construction: BSC Testnet (97) or a local test chain (31337).
    constructor(IERC7984Minimal token_) {
        if (block.chainid != 97 && block.chainid != 31337) revert TestnetOnly(block.chainid);
        token = token_;
    }

    // ------------------------------------------------------------------ open and join

    /// @notice Opens a cycle whose three totals become public after settlement.
    function openCycle(address[] calldata invited, uint40 submitWindow, uint40 fundWindow, uint40 exitDelay)
        external
        returns (uint256 cycleId)
    {
        return openCycle(invited, submitWindow, fundWindow, exitDelay, true);
    }

    /// @param submitWindow seconds for joining, submitting and confirming
    /// @param fundWindow seconds after that for netting and funding
    /// @param exitDelay seconds after that until any participant can take its deposit back
    /// @param revealTotals true publishes the three totals after settlement. False seals them for
    /// good: nobody can decrypt them, participants included, because two of 4 companies that share
    /// their own numbers could subtract them from the totals and learn about the other two.
    function openCycle(
        address[] calldata invited,
        uint40 submitWindow,
        uint40 fundWindow,
        uint40 exitDelay,
        bool revealTotals
    ) public returns (uint256 cycleId) {
        if (invited.length < MIN_PARTICIPANTS || invited.length > MAX_PARTICIPANTS) {
            revert InvalidParticipantCount(invited.length);
        }
        if (
            submitWindow == 0 || fundWindow == 0 || exitDelay == 0 || submitWindow > MAX_WINDOW
                || fundWindow > MAX_WINDOW || exitDelay > MAX_WINDOW
        ) revert InvalidWindow();

        cycleId = ++cycleCount;
        Cycle storage cycle = _cycles[cycleId];
        cycle.operator = msg.sender;
        cycle.phase = Phase.Open;
        cycle.revealTotals = revealTotals;
        // forge-lint: disable-next-line(unsafe-typecast)
        cycle.invitedCount = uint8(invited.length);
        cycle.openedBlock = uint48(block.number);
        uint40 submitDeadline = uint40(block.timestamp) + submitWindow;
        cycle.submitDeadline = submitDeadline;
        cycle.fundDeadline = submitDeadline + fundWindow;
        cycle.exitTime = submitDeadline + fundWindow + exitDelay;
        for (uint256 i; i < invited.length; ++i) {
            if (cycle.invited[invited[i]]) revert DuplicateInvite(invited[i]);
            cycle.invited[invited[i]] = true;
        }
        emit CycleOpened(cycleId, msg.sender, invited, revealTotals);
    }

    function join(uint256 cycleId) external {
        Cycle storage cycle = _openForSubmissions(cycleId);
        if (!cycle.invited[msg.sender]) revert NotInvited(cycleId, msg.sender);
        _books[cycleId].addParticipant(msg.sender);
        emit ParticipantJoined(cycleId, msg.sender);
    }

    // ------------------------------------------------------------------ dual-sign pair entries

    /// @notice Records everything the caller and one counterparty owe each other, both ways.
    /// @param iOwe encrypted amount the caller owes, an encrypted zero if nothing
    /// @param theyOwe encrypted amount the counterparty owes, an encrypted zero if nothing
    /// @dev Outsiders see that this pair filed an entry. They do not see amounts or direction. When
    /// every pair files, with zeros where nothing is owed, the entries say nothing about who trades.
    function submitPair(
        uint256 cycleId,
        address counterparty,
        externalEuint64 iOwe,
        externalEuint64 theyOwe,
        bytes calldata inputProof
    ) external returns (uint256 entryId) {
        _openForSubmissions(cycleId);
        entryId = _books[cycleId].propose(
            msg.sender, counterparty, FHE.fromExternal(iOwe, inputProof), FHE.fromExternal(theyOwe, inputProof)
        );
        _clearReady(cycleId, entryId);
        emit PairProposed(cycleId, entryId, msg.sender, counterparty);
    }

    /// @notice The other side submits its own two encrypted amounts, seen from its side.
    /// Both directions must be equal to the proposal for the entry to count.
    function confirmPair(
        uint256 cycleId,
        uint256 entryId,
        externalEuint64 iOwe,
        externalEuint64 theyOwe,
        bytes calldata inputProof
    ) external {
        _openForSubmissions(cycleId);
        ebool matched = _books[cycleId].confirm(
            entryId, msg.sender, FHE.fromExternal(iOwe, inputProof), FHE.fromExternal(theyOwe, inputProof)
        );
        _clearReady(cycleId, entryId);
        emit PairAnswered(cycleId, entryId, msg.sender, matched);
    }

    /// @notice Opens one or more match bits with a KMS proof. Anyone may call.
    function resolveMatches(
        uint256 cycleId,
        uint256[] calldata entryIds,
        bool[] calldata results,
        bytes calldata proof
    ) external {
        Phase phase = _cycles[cycleId].phase;
        if (phase != Phase.Open && phase != Phase.Netting) revert WrongPhase(cycleId, phase);
        _books[cycleId].resolveMatches(entryIds, results, proof);
        for (uint256 i; i < entryIds.length; ++i) {
            if (results[i]) {
                emit PairConfirmed(cycleId, entryIds[i]);
            } else {
                _clearReady(cycleId, entryIds[i]);
                _recordRefusal(cycleId, entryIds[i], RefusalReason.AmountMismatch);
            }
        }
    }

    /// @notice Either side ends an entry that is not confirmed yet.
    function rejectPair(uint256 cycleId, uint256 entryId) external {
        _openForSubmissions(cycleId);
        bool byProposer = _books[cycleId].reject(entryId, msg.sender);
        _clearReady(cycleId, entryId);
        if (byProposer) {
            // Taking back your own entry is not a refused claim, so it stays out of the counter.
            emit PairRefused(cycleId, entryId, RefusalReason.WithdrawnByProposer);
        } else {
            _recordRefusal(cycleId, entryId, RefusalReason.RejectedByCounterparty);
        }
    }

    // ------------------------------------------------------------------ netting

    /// @notice Says that the caller has nothing left to file or confirm.
    /// @dev Any later change to one of the caller's entries clears the signal, so a company never
    /// agrees to close on books that changed after it looked.
    function signalReady(uint256 cycleId) external {
        Cycle storage cycle = _openForSubmissions(cycleId);
        _books[cycleId].indexOf(msg.sender);
        if (cycle.ready[msg.sender]) revert AlreadyReady(cycleId, msg.sender);
        cycle.ready[msg.sender] = true;
        ++cycle.readyCount;
        emit ParticipantReady(cycleId, msg.sender);
    }

    /// @notice Closes submissions. Anyone may call once the submit deadline has passed, or earlier
    /// when every invited company is ready. The operator has no shortcut, so it cannot censor an
    /// entry by closing before a company had its full window.
    function closeSubmissions(uint256 cycleId) external {
        Cycle storage cycle = _inPhase(cycleId, Phase.Open);
        if (block.timestamp <= cycle.submitDeadline && cycle.readyCount != cycle.invitedCount) {
            revert TooEarly(cycleId, uint256(cycle.submitDeadline) + 1);
        }
        uint256 joined = _books[cycleId].participants.length;
        if (joined < MIN_PARTICIPANTS) revert InvalidParticipantCount(joined);
        _books[cycleId].close();
        cycle.phase = Phase.Netting;
        emit SubmissionsClosed(cycleId);
    }

    /// @notice Runs a batch of encrypted netting. Anyone may call until it completes.
    function computeNetting(uint256 cycleId, uint256 maxSteps) external {
        Cycle storage cycle = _inPhase(cycleId, Phase.Netting);
        ScrittaNetting.Book storage book = _books[cycleId];
        (uint256[] memory refused, uint256 refusedCount) = book.step(maxSteps);
        for (uint256 i; i < refusedCount; ++i) {
            _recordRefusal(cycleId, refused[i], RefusalReason.NeverConfirmed);
        }
        emit NettingAdvanced(cycleId, book.entryCursor, book.partyCursor);
        if (book.netted) {
            cycle.phase = Phase.Funding;
            emit NettingCompleted(cycleId, book.gross, book.cancelled, book.net);
        }
    }

    // ------------------------------------------------------------------ funding and settlement

    /// @notice Moves an encrypted amount of the token into the caller's clearing deposit.
    /// @dev Needs token.setOperator(this, until) first. A participant that owes nothing can deposit
    /// an encrypted zero, so that depositing does not single out the net debtors.
    function deposit(uint256 cycleId, externalEuint64 encryptedAmount, bytes calldata inputProof) external {
        Cycle storage cycle = _cycles[cycleId];
        Phase phase = cycle.phase;
        if (phase != Phase.Open && phase != Phase.Netting && phase != Phase.Funding) revert WrongPhase(cycleId, phase);
        _books[cycleId].indexOf(msg.sender);

        euint64 amount = FHE.fromExternal(encryptedAmount, inputProof);
        FHE.allowTransient(amount, address(token));
        // The token moves zero when the holder cannot cover the amount, so credit what moved.
        euint64 moved = token.confidentialTransferFrom(msg.sender, address(this), amount);
        euint64 balance = FHE.add(cycle.deposits[msg.sender], moved);
        FHE.allowThis(balance);
        FHE.allow(balance, msg.sender);
        cycle.deposits[msg.sender] = balance;
        emit Deposited(cycleId, msg.sender, moved);
    }

    /// @notice Computes the encrypted "every net debtor is funded" bit.
    /// @dev The operator can call it early once every participant has deposited (zero counts), so an
    /// operator cannot refuse a cycle by rushing it. After the fund deadline anyone can call.
    function requestSettlement(uint256 cycleId) external {
        Cycle storage cycle = _inPhase(cycleId, Phase.Funding);
        bool early = block.timestamp <= cycle.fundDeadline;
        if (early && msg.sender != cycle.operator) revert TooEarly(cycleId, uint256(cycle.fundDeadline) + 1);
        ScrittaNetting.Book storage book = _books[cycleId];
        uint256 count = book.participants.length;
        // A pairwise tree keeps the dependency chain short enough for 20 participants.
        ebool[] memory bits = new ebool[](count);
        for (uint256 i; i < count; ++i) {
            address account = book.participants[i];
            euint64 balance = cycle.deposits[account];
            if (euint64.unwrap(balance) == 0) {
                if (early) revert DepositMissing(cycleId, account);
                balance = FHE.asEuint64(0);
            }
            bits[i] = FHE.le(book.netPayables[i], balance);
        }
        while (count > 1) {
            uint256 next;
            for (uint256 i; i < count; i += 2) {
                bits[next++] = i + 1 < count ? FHE.and(bits[i], bits[i + 1]) : bits[i];
            }
            count = next;
        }
        ebool funded = bits[0];
        FHE.allowThis(funded);
        FHE.makePubliclyDecryptable(funded);
        cycle.funded = funded;
        cycle.phase = Phase.FundingCheck;
        emit FundingCheckRequested(cycleId, funded);
    }

    /// @notice Opens the funding bit with a KMS proof. Anyone may call.
    function finalizeFunding(uint256 cycleId, bool funded, bytes calldata proof) external {
        Cycle storage cycle = _inPhase(cycleId, Phase.FundingCheck);
        bytes32[] memory handles = new bytes32[](1);
        handles[0] = ebool.unwrap(cycle.funded);
        FHE.checkSignatures(handles, abi.encode(funded), proof);
        if (funded) {
            cycle.phase = Phase.Settling;
            emit CycleFunded(cycleId);
        } else {
            cycle.phase = Phase.Refused;
            emit CycleRefused(cycleId);
        }
    }

    /// @notice Pays participants [from, to). Anyone may call, in any order and any batch size.
    /// @dev Every participant gets one encrypted transfer of deposit - net payable + net receivable,
    /// so the transfer list does not show who was a net debtor and who was a net creditor.
    function settle(uint256 cycleId, uint256 from, uint256 to) external {
        Cycle storage cycle = _inPhase(cycleId, Phase.Settling);
        ScrittaNetting.Book storage book = _books[cycleId];
        uint256 count = book.participants.length;
        if (to > count) to = count;
        for (uint256 i = from; i < to; ++i) {
            address account = book.participants[i];
            if (cycle.paid[account]) continue;
            cycle.paid[account] = true;
            ++cycle.paidCount;
            euint64 remaining = FHE.sub(cycle.deposits[account], book.netPayables[i]);
            euint64 payout = FHE.add(remaining, book.netReceivables[i]);
            cycle.deposits[account] = euint64.wrap(0);
            emit ParticipantSettled(cycleId, account, _send(account, payout));
        }
        if (cycle.paidCount == count) {
            cycle.phase = Phase.Settled;
            cycle.receiptBlock = uint48(block.number);
            ++settledCycles;
            // At most the three totals become public. Per-party values stay private.
            if (cycle.revealTotals) {
                FHE.makePubliclyDecryptable(book.gross);
                FHE.makePubliclyDecryptable(book.cancelled);
                FHE.makePubliclyDecryptable(book.net);
            }
            emit CycleSettled(cycleId, book.gross, book.cancelled, book.net);
        }
    }

    /// @notice Stores the three totals on-chain after checking the KMS proof. Anyone may call.
    function verifyReceipt(uint256 cycleId, uint64 gross, uint64 cancelled, uint64 net, bytes calldata proof)
        external
    {
        Cycle storage cycle = _inPhase(cycleId, Phase.Settled);
        if (!cycle.revealTotals) revert TotalsSealed(cycleId);
        if (cycle.totalsVerified) revert ReceiptAlreadyVerified(cycleId);
        ScrittaNetting.Book storage book = _books[cycleId];
        bytes32[] memory handles = new bytes32[](3);
        handles[0] = euint64.unwrap(book.gross);
        handles[1] = euint64.unwrap(book.cancelled);
        handles[2] = euint64.unwrap(book.net);
        // Emits PublicDecryptionVerified with the three totals, the only amounts ever in an event.
        FHE.checkSignatures(handles, abi.encode(gross, cancelled, net), proof);
        cycle.receiptBlock = uint48(block.number);
        cycle.totalsVerified = true;
        cycle.grossTotal = gross;
        cycle.cancelledTotal = cancelled;
        cycle.netTotal = net;
        emit ReceiptVerified(cycleId);
    }

    // ------------------------------------------------------------------ scoped auditor view

    /// @notice Lets one auditor decrypt the caller's own net position in one cycle, read only.
    /// @dev Covers the caller's net payable and net receivable and nothing else: no pair entry, no
    /// gross sum, no other company. Zama's access list has no removal, so a grant is permanent.
    function grantAuditorView(uint256 cycleId, address auditor) external {
        if (auditor == address(0)) revert InvalidAuditor();
        ScrittaNetting.Book storage book = _books[cycleId];
        if (!book.netted) revert WrongPhase(cycleId, _cycles[cycleId].phase);
        uint256 i = book.indexOf(msg.sender);
        FHE.allow(book.netPayables[i], auditor);
        FHE.allow(book.netReceivables[i], auditor);
        emit AuditorViewGranted(cycleId, msg.sender, auditor);
    }

    // ------------------------------------------------------------------ exit

    /// @notice Takes back the caller's own deposit from a refused cycle, or from any cycle that did
    /// not reach settlement by its exit time. Needs no operator, relayer or KMS.
    function withdrawDeposit(uint256 cycleId) external {
        Cycle storage cycle = _cycles[cycleId];
        Phase phase = cycle.phase;
        if (phase != Phase.Refused && phase != Phase.Expired) {
            if (phase == Phase.None || phase == Phase.Settling || phase == Phase.Settled) {
                revert WrongPhase(cycleId, phase);
            }
            if (block.timestamp < cycle.exitTime) revert TooEarly(cycleId, cycle.exitTime);
            cycle.phase = Phase.Expired;
            emit CycleExpired(cycleId);
        }
        euint64 balance = cycle.deposits[msg.sender];
        if (euint64.unwrap(balance) == 0) revert NothingToWithdraw(cycleId, msg.sender);
        cycle.deposits[msg.sender] = euint64.wrap(0);
        emit DepositWithdrawn(cycleId, msg.sender, _send(msg.sender, balance));
    }

    // ------------------------------------------------------------------ views

    struct CycleView {
        address operator;
        Phase phase;
        uint40 submitDeadline;
        uint40 fundDeadline;
        uint40 exitTime;
        uint48 openedBlock;
        uint48 receiptBlock;
        bool revealTotals;
        uint8 invitedCount;
        uint8 readyCount;
        address[] participants;
        uint256 entryCount;
        uint256 confirmedCount;
        ebool funded;
        euint64 gross;
        euint64 cancelled;
        euint64 net;
        bool totalsVerified;
        uint64 grossTotal;
        uint64 cancelledTotal;
        uint64 netTotal;
    }

    function getCycle(uint256 cycleId) external view returns (CycleView memory view_) {
        Cycle storage cycle = _cycles[cycleId];
        ScrittaNetting.Book storage book = _books[cycleId];
        view_.operator = cycle.operator;
        view_.phase = cycle.phase;
        view_.submitDeadline = cycle.submitDeadline;
        view_.fundDeadline = cycle.fundDeadline;
        view_.exitTime = cycle.exitTime;
        view_.openedBlock = cycle.openedBlock;
        view_.receiptBlock = cycle.receiptBlock;
        view_.revealTotals = cycle.revealTotals;
        view_.invitedCount = cycle.invitedCount;
        view_.readyCount = cycle.readyCount;
        view_.participants = book.participants;
        view_.entryCount = book.entries.length;
        view_.confirmedCount = book.confirmedCount;
        view_.funded = cycle.funded;
        view_.gross = book.gross;
        view_.cancelled = book.cancelled;
        view_.net = book.net;
        view_.totalsVerified = cycle.totalsVerified;
        view_.grossTotal = cycle.grossTotal;
        view_.cancelledTotal = cycle.cancelledTotal;
        view_.netTotal = cycle.netTotal;
    }

    struct EntryView {
        address low;
        address high;
        address proposer;
        ScrittaNetting.EntryStatus status;
        euint64 lowOwes;
        euint64 highOwes;
        ebool matched;
    }

    function getEntry(uint256 cycleId, uint256 entryId) external view returns (EntryView memory) {
        ScrittaNetting.Book storage book = _books[cycleId];
        ScrittaNetting.Entry memory entry = book.entryAt(entryId);
        return EntryView({
            low: book.participants[entry.low],
            high: book.participants[entry.high],
            proposer: book.participants[entry.proposer],
            status: entry.status,
            lowOwes: entry.lowOwes,
            highOwes: entry.highOwes,
            matched: entry.matched
        });
    }

    struct PositionView {
        euint64 payables;
        euint64 receivables;
        euint64 netPayable;
        euint64 netReceivable;
        euint64 deposited;
        bool paid;
    }

    /// @notice Encrypted handles of one participant. Only that participant can decrypt them, plus an
    /// auditor it chose, for the two net values.
    function getPosition(uint256 cycleId, address account) external view returns (PositionView memory) {
        ScrittaNetting.Book storage book = _books[cycleId];
        uint256 i = book.indexOf(account);
        Cycle storage cycle = _cycles[cycleId];
        return PositionView({
            payables: book.payables[i],
            receivables: book.receivables[i],
            netPayable: book.netPayables[i],
            netReceivable: book.netReceivables[i],
            deposited: cycle.deposits[account],
            paid: cycle.paid[account]
        });
    }

    function isInvited(uint256 cycleId, address account) external view returns (bool) {
        return _cycles[cycleId].invited[account];
    }

    function isReady(uint256 cycleId, address account) external view returns (bool) {
        return _cycles[cycleId].ready[account];
    }

    // ------------------------------------------------------------------ private

    /// @dev Both sides of a changed entry have to look again before the books can close early.
    function _clearReady(uint256 cycleId, uint256 entryId) private {
        Cycle storage cycle = _cycles[cycleId];
        ScrittaNetting.Book storage book = _books[cycleId];
        ScrittaNetting.Entry storage entry = book.entries[entryId];
        address[2] memory sides = [book.participants[entry.low], book.participants[entry.high]];
        for (uint256 i; i < 2; ++i) {
            if (cycle.ready[sides[i]]) {
                cycle.ready[sides[i]] = false;
                --cycle.readyCount;
            }
        }
    }

    function _send(address to, euint64 amount) private returns (euint64) {
        FHE.allowTransient(amount, address(token));
        return token.confidentialTransfer(to, amount);
    }

    function _recordRefusal(uint256 cycleId, uint256 entryId, RefusalReason reason) private {
        ++refusedEntries;
        emit PairRefused(cycleId, entryId, reason);
    }

    function _inPhase(uint256 cycleId, Phase expected) private view returns (Cycle storage cycle) {
        cycle = _cycles[cycleId];
        if (cycle.phase != expected) revert WrongPhase(cycleId, cycle.phase);
    }

    function _openForSubmissions(uint256 cycleId) private view returns (Cycle storage cycle) {
        cycle = _inPhase(cycleId, Phase.Open);
        if (block.timestamp > cycle.submitDeadline) revert DeadlinePassed(cycleId);
    }
}
