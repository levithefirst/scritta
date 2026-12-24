// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {ebool, euint64, externalEuint64} from "encrypted-types/EncryptedTypes.sol";
import {Vm} from "forge-std/Vm.sol";
import {ClearingBase} from "./ClearingBase.sol";
import {ScrittaClearing} from "../src/ScrittaClearing.sol";
import {ScrittaNetting} from "../src/ScrittaNetting.sol";

contract ScenarioTest is ClearingBase {
    function test_canonicalScenarioEndToEnd() public {
        uint256 id = _open(4);
        _scenario(id);
        _close(id);
        _net(id, 100);

        assertEq(_netPayable(id, 0), 5_000 * USDC, "A pays 5,000");
        assertEq(_netPayable(id, 1), 10_000 * USDC, "B pays 10,000");
        assertEq(_netReceivable(id, 2), 15_000 * USDC, "C receives 15,000");
        assertEq(_netPayable(id, 3), 0);
        assertEq(_netReceivable(id, 3), 0);
        assertEq(_netReceivable(id, 0), 0);
        assertEq(_netReceivable(id, 1), 0);
        assertEq(_netPayable(id, 2), 0);

        _deposit(id, 0, 5_000 * USDC);
        _deposit(id, 1, 10_000 * USDC);
        _deposit(id, 2, 0);
        _deposit(id, 3, 0);
        assertTrue(_requestAndFinalize(id));
        clearing.settle(id, 0, 4);

        assertEq(_phase(id), uint8(ScrittaClearing.Phase.Settled));
        assertEq(_balance(0), 0);
        assertEq(_balance(1), 0);
        assertEq(_balance(2), 15_000 * USDC);
        assertEq(_balance(3), 0);

        ScrittaClearing.CycleView memory c = clearing.getCycle(id);
        bytes32[] memory handles = new bytes32[](3);
        handles[0] = euint64.unwrap(c.gross);
        handles[1] = euint64.unwrap(c.cancelled);
        handles[2] = euint64.unwrap(c.net);
        (, bytes memory proof) = decryptPublicWithSignatures(handles);
        vm.expectRevert();
        clearing.verifyReceipt(id, 120_001 * USDC, 105_000 * USDC, 15_000 * USDC, proof);
        clearing.verifyReceipt(id, 120_000 * USDC, 105_000 * USDC, 15_000 * USDC, proof);
        c = clearing.getCycle(id);
        assertTrue(c.totalsVerified);
        assertEq(c.grossTotal, 120_000 * USDC);
        assertEq(c.cancelledTotal, 105_000 * USDC);
        assertEq(c.netTotal, 15_000 * USDC);
        assertEq(c.cancelledTotal * 1000 / c.grossTotal, 875, "87.5 percent");
        assertEq(clearing.settledCycles(), 1);
        assertEq(clearing.refusedEntries(), 0);
    }

    function test_batchedNettingGivesTheSameResult() public {
        uint256 id = _open(4);
        _scenario(id);
        _close(id);
        _net(id, 1);
        assertEq(_netPayable(id, 0), 5_000 * USDC);
        assertEq(_netPayable(id, 1), 10_000 * USDC);
        assertEq(_netReceivable(id, 2), 15_000 * USDC);
        assertEq(plaintextOf(clearing.getCycle(id).cancelled), 105_000 * USDC);
    }

    function test_excessDepositComesBack() public {
        uint256 id = _open(4);
        _scenario(id);
        _deposit(id, 0, 9_000 * USDC); // before netting, 4,000 more than needed
        _deposit(id, 1, 10_000 * USDC);
        _deposit(id, 2, 1 * USDC);
        _deposit(id, 3, 0);
        _close(id);
        _net(id, 100);
        assertTrue(_requestAndFinalize(id));
        clearing.settle(id, 2, 4); // any order, any batch
        clearing.settle(id, 0, 99);
        assertEq(_balance(0), 4_000 * USDC);
        assertEq(_balance(2), 15_001 * USDC);
        assertEq(_phase(id), uint8(ScrittaClearing.Phase.Settled));
    }

    function test_repeatedSettleBatchPaysOnce() public {
        uint256 id = _open(4);
        _scenario(id);
        for (uint256 i; i < 4; ++i) _deposit(id, i, 10_000 * USDC);
        _close(id);
        _net(id, 100);
        assertTrue(_requestAndFinalize(id));
        clearing.settle(id, 2, 3);
        clearing.settle(id, 2, 3);
        assertEq(_balance(2), 25_000 * USDC);
        assertEq(_phase(id), uint8(ScrittaClearing.Phase.Settling));
    }
}

contract DualSignTest is ClearingBase {
    uint256 internal id;

    function setUp() public override {
        super.setUp();
        id = _open(4);
    }

    /// A claims B owes A 50,000 and tries to confirm its own claim.
    function test_spoofedClaimCannotBeSelfConfirmed() public {
        uint256 entry = _submit(id, 0, 1, 0, 50_000 * USDC);
        (externalEuint64 a, externalEuint64 b, bytes memory proof) = _encryptTwo(0, 0, 50_000 * USDC);
        vm.expectRevert(abi.encodeWithSelector(ScrittaNetting.OnlyCounterpartyCanConfirm.selector, entry, party[0]));
        vm.prank(party[0]);
        clearing.confirmPair(id, entry, a, b, proof);
    }

    function test_thirdPartyCannotConfirmOrReject() public {
        uint256 entry = _submit(id, 0, 1, 0, 50_000 * USDC);
        (externalEuint64 a, externalEuint64 b, bytes memory proof) = _encryptTwo(2, 50_000 * USDC, 0);
        bytes memory refusal = abi.encodeWithSelector(ScrittaNetting.NotPartyToEntry.selector, entry, party[2]);
        vm.expectRevert(refusal);
        vm.prank(party[2]);
        clearing.confirmPair(id, entry, a, b, proof);
        vm.expectRevert(refusal);
        vm.prank(party[2]);
        clearing.rejectPair(id, entry);
    }

    function test_unconfirmedClaimIsRefusedAtNettingAndCountsZero() public {
        uint256 entry = _submit(id, 0, 1, 0, 50_000 * USDC);
        _agree(id, 1, 2, 100 * USDC, 0);
        _close(id);
        vm.expectEmit(address(clearing));
        emit ScrittaClearing.PairRefused(id, entry, ScrittaClearing.RefusalReason.NeverConfirmed);
        clearing.computeNetting(id, 100);
        assertEq(_netPayable(id, 1), 100 * USDC, "only the confirmed 100 counts");
        assertEq(_netReceivable(id, 0), 0);
        assertEq(plaintextOf(clearing.getCycle(id).gross), 100 * USDC);
        assertEq(clearing.refusedEntries(), 1);
    }

    /// Each direction is checked on its own, and a mismatch in one voids both.
    function test_mismatchInEitherDirectionIsRefused() public {
        uint64[2][2] memory answers = [[uint64(5_000 * USDC), 7 * USDC], [uint64(50_000 * USDC), 8 * USDC]];
        for (uint256 i; i < 2; ++i) {
            uint256 entry = _submit(id, 0, 1, 7 * USDC, 50_000 * USDC);
            _confirm(id, entry, 1, answers[i][0], answers[i][1]);
            assertFalse(_resolve(id, entry));
            ScrittaClearing.EntryView memory e = clearing.getEntry(id, entry);
            assertEq(uint8(e.status), uint8(ScrittaNetting.EntryStatus.Refused));
            assertEq(plaintextOf(e.lowOwes), 0, "a mismatch is worth zero");
            assertEq(plaintextOf(e.highOwes), 0, "in both directions");
            assertEq(clearing.refusedEntries(), i + 1);
        }
        _agree(id, 1, 0, 5_000 * USDC, 7 * USDC); // the pair can be recorded again, correctly
    }

    /// Repeating the proposer's numbers without mirroring them is a disagreement.
    function test_swappedDirectionIsAMismatch() public {
        uint256 entry = _submit(id, 0, 1, 10, 20);
        _confirm(id, entry, 1, 10, 20);
        assertFalse(_resolve(id, entry));
    }

    function test_matchResultCannotBeForged() public {
        uint256 entry = _submit(id, 0, 1, 0, 50_000 * USDC);
        _confirm(id, entry, 1, 5_000 * USDC, 0);
        (, bytes memory proof) = decryptPublicWithSignatures(clearing.getEntry(id, entry).matched);
        uint256[] memory ids = new uint256[](1);
        bool[] memory results = new bool[](1);
        ids[0] = entry;
        results[0] = true;
        vm.expectRevert();
        clearing.resolveMatches(id, ids, results, proof);
    }

    function test_resolvesManyMatchesWithOneProof() public {
        uint256 a = _submit(id, 0, 1, 7, 0);
        uint256 b = _submit(id, 1, 2, 9, 0);
        _confirm(id, a, 1, 0, 7);
        _confirm(id, b, 2, 0, 8);
        bytes32[] memory handles = new bytes32[](2);
        handles[0] = ebool.unwrap(clearing.getEntry(id, a).matched);
        handles[1] = ebool.unwrap(clearing.getEntry(id, b).matched);
        (, bytes memory proof) = decryptPublicWithSignatures(handles);
        uint256[] memory ids = new uint256[](2);
        bool[] memory results = new bool[](2);
        (ids[0], ids[1]) = (a, b);
        results[0] = true;
        clearing.resolveMatches(id, ids, results, proof);
        assertEq(clearing.getCycle(id).confirmedCount, 1);
        assertEq(clearing.refusedEntries(), 1);
    }

    /// One live entry per pair, whichever side files it.
    function test_duplicatePairIsRefusedFromBothSides() public {
        _submit(id, 0, 1, 10, 0);
        for (uint256 by; by < 2; ++by) {
            (externalEuint64 a, externalEuint64 b, bytes memory proof) = _encryptTwo(by, 10, 0);
            vm.expectRevert(
                abi.encodeWithSelector(ScrittaNetting.DuplicatePair.selector, party[by], party[1 - by])
            );
            vm.prank(party[by]);
            clearing.submitPair(id, party[1 - by], a, b, proof);
        }
    }

    function test_selfPairIsRefused() public {
        (externalEuint64 a, externalEuint64 b, bytes memory proof) = _encryptTwo(0, 10, 0);
        vm.expectRevert(abi.encodeWithSelector(ScrittaNetting.SelfPair.selector, party[0]));
        vm.prank(party[0]);
        clearing.submitPair(id, party[0], a, b, proof);
    }

    function test_nettingWaitsForPendingMatches() public {
        uint256 entry = _submit(id, 0, 1, 10, 0);
        _confirm(id, entry, 1, 0, 10);
        _close(id);
        vm.expectRevert(abi.encodeWithSelector(ScrittaNetting.MatchUnresolved.selector, entry));
        clearing.computeNetting(id, 100);
        assertTrue(_resolve(id, entry));
        _net(id, 100);
        assertEq(_netPayable(id, 0), 10);
    }

    function test_counterpartyCanRejectAndProposerCanWithdraw() public {
        uint256 entry = _submit(id, 0, 1, 0, 50_000 * USDC);
        vm.prank(party[1]);
        clearing.rejectPair(id, entry);
        assertEq(clearing.refusedEntries(), 1);
        entry = _submit(id, 0, 1, 0, 1);
        vm.prank(party[0]);
        clearing.rejectPair(id, entry);
        assertEq(clearing.refusedEntries(), 1, "own withdrawal is not a refused claim");
    }

    /// Without the cap, two agreed amounts could wrap a sum and mint receivables.
    function test_oversizedAmountCannotWrapTheBooks() public {
        for (uint256 direction; direction < 2; ++direction) {
            uint64 big = type(uint64).max;
            uint256 entry = direction == 0 ? _submit(id, 0, 1, big, 0) : _submit(id, 0, 1, 0, big);
            if (direction == 0) _confirm(id, entry, 1, 0, big);
            else _confirm(id, entry, 1, big, 0);
            assertFalse(_resolve(id, entry));
        }
        _agree(id, 0, 1, ScrittaNetting.MAX_OBLIGATION, ScrittaNetting.MAX_OBLIGATION);
    }

    function test_onlyInvitedCanJoin() public {
        vm.expectRevert(abi.encodeWithSelector(ScrittaClearing.NotInvited.selector, id, outsider));
        vm.prank(outsider);
        clearing.join(id);
    }

    function test_noSubmissionsAfterDeadline() public {
        (externalEuint64 a, externalEuint64 b, bytes memory proof) = _encryptTwo(0, 10, 0);
        vm.warp(block.timestamp + 1 days + 1);
        vm.expectRevert(abi.encodeWithSelector(ScrittaClearing.DeadlinePassed.selector, id));
        vm.prank(party[0]);
        clearing.submitPair(id, party[1], a, b, proof);
    }

    /// Someone else's input proof cannot be replayed.
    function test_stolenInputProofIsRefused() public {
        (externalEuint64 a, externalEuint64 b, bytes memory proof) = _encryptTwo(0, 10, 0);
        vm.expectRevert();
        vm.prank(party[1]);
        clearing.submitPair(id, party[2], a, b, proof);
    }
}

contract FundingAndExitTest is ClearingBase {
    uint256 internal id;

    function setUp() public override {
        super.setUp();
        id = _open(4);
        _scenario(id);
    }

    function test_underfundedCycleIsRefusedAndRefunded() public {
        _close(id);
        _net(id, 100);
        _deposit(id, 0, 5_000 * USDC);
        _deposit(id, 1, 9_999 * USDC); // short by 1
        _deposit(id, 2, 0);
        _deposit(id, 3, 0);
        assertFalse(_requestAndFinalize(id));
        assertEq(_phase(id), uint8(ScrittaClearing.Phase.Refused));
        vm.expectRevert(
            abi.encodeWithSelector(ScrittaClearing.WrongPhase.selector, id, ScrittaClearing.Phase.Refused)
        );
        clearing.settle(id, 0, 4);
        vm.prank(party[0]);
        clearing.withdrawDeposit(id);
        vm.prank(party[1]);
        clearing.withdrawDeposit(id);
        assertEq(_balance(0), 5_000 * USDC);
        assertEq(_balance(1), 9_999 * USDC);
        assertEq(_balance(2), 0);
        vm.expectRevert(abi.encodeWithSelector(ScrittaClearing.NothingToWithdraw.selector, id, party[0]));
        vm.prank(party[0]);
        clearing.withdrawDeposit(id);
    }

    /// A deposit larger than the wallet balance moves zero and is credited as zero.
    function test_unbackedDepositIsWorthZero() public {
        vm.prank(party[0]);
        token.setOperator(address(clearing), uint48(block.timestamp + 1 hours));
        (externalEuint64 v, bytes memory proof) = encryptUint64(5_000 * USDC, address(clearing), party[0]);
        vm.prank(party[0]);
        clearing.deposit(id, v, proof);
        assertEq(plaintextOf(clearing.getPosition(id, party[0]).deposited), 0);
    }

    function test_operatorCannotRushFunding() public {
        _close(id);
        _net(id, 100);
        _deposit(id, 0, 5_000 * USDC);
        vm.expectRevert(abi.encodeWithSelector(ScrittaClearing.DepositMissing.selector, id, party[1]));
        vm.prank(operator);
        clearing.requestSettlement(id);
        uint256 fundDeadline = clearing.getCycle(id).fundDeadline;
        vm.expectRevert(abi.encodeWithSelector(ScrittaClearing.TooEarly.selector, id, fundDeadline + 1));
        vm.prank(party[0]);
        clearing.requestSettlement(id);
    }

    function test_anyoneCanDriveTheCycleWithoutTheOperator() public {
        vm.warp(clearing.getCycle(id).submitDeadline + 1);
        vm.startPrank(outsider);
        clearing.closeSubmissions(id);
        clearing.computeNetting(id, 100);
        vm.stopPrank();
        _deposit(id, 0, 5_000 * USDC);
        _deposit(id, 1, 10_000 * USDC);
        vm.warp(clearing.getCycle(id).fundDeadline + 1);
        vm.prank(outsider);
        clearing.requestSettlement(id); // C and D never deposited, and owe nothing
        (bool funded, bytes memory proof) = decryptPublicWithSignatures(clearing.getCycle(id).funded);
        clearing.finalizeFunding(id, funded, proof);
        vm.prank(outsider);
        clearing.settle(id, 0, 4);
        assertEq(_balance(2), 15_000 * USDC);
    }

    function test_fundingResultCannotBeForged() public {
        _close(id);
        _net(id, 100);
        for (uint256 i; i < 4; ++i) _deposit(id, i, 0);
        vm.prank(operator);
        clearing.requestSettlement(id);
        (, bytes memory proof) = decryptPublicWithSignatures(clearing.getCycle(id).funded);
        vm.expectRevert();
        clearing.finalizeFunding(id, true, proof);
    }

    function test_exitAfterTimeoutWithoutOperator() public {
        _deposit(id, 0, 5_000 * USDC);
        uint256 exitTime = clearing.getCycle(id).exitTime;
        vm.expectRevert(abi.encodeWithSelector(ScrittaClearing.TooEarly.selector, id, exitTime));
        vm.prank(party[0]);
        clearing.withdrawDeposit(id);
        vm.warp(exitTime);
        vm.prank(party[0]);
        clearing.withdrawDeposit(id);
        assertEq(_balance(0), 5_000 * USDC);
        assertEq(_phase(id), uint8(ScrittaClearing.Phase.Expired));
        vm.expectRevert();
        vm.prank(operator);
        clearing.closeSubmissions(id);
    }

    function test_depositsOfOneCycleCannotPayAnother() public {
        _deposit(id, 0, 5_000 * USDC);
        uint256 second = _open(4);
        vm.warp(clearing.getCycle(second).exitTime);
        vm.expectRevert(abi.encodeWithSelector(ScrittaClearing.NothingToWithdraw.selector, second, party[0]));
        vm.prank(party[0]);
        clearing.withdrawDeposit(second);
    }
}

contract PermissionsTest is ClearingBase {
    uint256 internal id;

    function setUp() public override {
        super.setUp();
        id = _open(4);
        _scenario(id);
        _close(id);
        _net(id, 100);
    }

    function test_onlyTheTwoSidesReadAnEntry() public {
        for (uint256 entry; entry < 6; ++entry) {
            ScrittaClearing.EntryView memory e = clearing.getEntry(id, entry);
            euint64[2] memory amounts = [e.lowOwes, e.highOwes];
            for (uint256 k; k < 2; ++k) {
                for (uint256 i; i < 4; ++i) {
                    bool isSide = party[i] == e.low || party[i] == e.high;
                    assertEq(_canDecrypt(amounts[k], partyKey[i]), isSide);
                }
                assertFalse(_canDecrypt(amounts[k], outsiderKey));
                assertFalse(_isPublic(amounts[k]));
            }
        }
    }

    /// Two cycles with the same pair and the debt reversed look the same from outside: same event
    /// topics and lengths, same storage shape, and a non-zero ciphertext in both directions.
    function test_directionIsNotVisibleOutside() public {
        bytes32[2] memory shape;
        for (uint256 way; way < 2; ++way) {
            uint256 cycle = _open(4);
            vm.recordLogs();
            uint256 entry = _submit(cycle, 0, 1, way == 0 ? 900 : 0, way == 0 ? 0 : 900);
            _confirm(cycle, entry, 1, way == 0 ? 0 : 900, way == 0 ? 900 : 0);
            Vm.Log[] memory logs = vm.getRecordedLogs();
            bytes memory seen;
            for (uint256 i; i < logs.length; ++i) {
                if (logs[i].emitter == address(clearing) && logs[i].topics.length > 3) {
                    seen = abi.encode(seen, logs[i].topics[0], logs[i].topics[2], logs[i].topics[3], logs[i].data.length);
                }
            }
            shape[way] = keccak256(seen);
            ScrittaClearing.EntryView memory e = clearing.getEntry(cycle, entry);
            assertEq(e.low, party[0]);
            assertEq(e.high, party[1]);
            assertTrue(euint64.unwrap(e.lowOwes) != 0 && euint64.unwrap(e.highOwes) != 0);
            assertTrue(euint64.unwrap(e.lowOwes) != euint64.unwrap(e.highOwes));
            assertFalse(_isPublic(e.lowOwes));
            assertFalse(_isPublic(e.highOwes));
        }
        assertEq(shape[0], shape[1]);
    }

    function test_onlyTheOwnerReadsANetPosition() public {
        for (uint256 owner; owner < 4; ++owner) {
            ScrittaClearing.PositionView memory p = clearing.getPosition(id, party[owner]);
            for (uint256 i; i < 4; ++i) {
                assertEq(_canDecrypt(p.netPayable, partyKey[i]), i == owner);
                assertEq(_canDecrypt(p.netReceivable, partyKey[i]), i == owner);
                assertEq(_canDecrypt(p.payables, partyKey[i]), i == owner);
                assertEq(_canDecrypt(p.receivables, partyKey[i]), i == owner);
            }
            assertFalse(_canDecrypt(p.netPayable, outsiderKey));
            assertFalse(_isPublic(p.netPayable));
            assertFalse(_isPublic(p.netReceivable));
        }
    }

    function test_totalsStayPrivateUntilSettlement() public {
        ScrittaClearing.CycleView memory c = clearing.getCycle(id);
        assertFalse(_isPublic(c.gross));
        assertFalse(_isPublic(c.cancelled));
        assertFalse(_isPublic(c.net));
    }
}

contract NPartyTest is ClearingBase {
    /// Random sparse books, checked against plaintext netting done in the test.
    /// forge-config: default.fuzz.runs = 6
    function testFuzz_matchesPlaintextNetting(uint256 seed) public {
        disableHCULimits(); // a whole test runs as one transaction
        uint256 n = 4 + seed % 3;
        uint256 id = _open(n);
        uint256[] memory pays = new uint256[](n);
        uint256[] memory gets = new uint256[](n);
        uint256 gross;
        for (uint256 x; x < n; ++x) {
            for (uint256 y = x + 1; y < n; ++y) {
                uint256 r = uint256(keccak256(abi.encode(seed, x, y)));
                if (r % 3 == 0) continue; // some pairs do not file
                uint64 xOwes = r % 5 == 0 ? 0 : uint64((r >> 8) % ScrittaNetting.MAX_OBLIGATION);
                uint64 yOwes = r % 7 < 3 ? 0 : uint64((r >> 72) % ScrittaNetting.MAX_OBLIGATION);
                _agree(id, x, y, xOwes, yOwes);
                pays[x] += xOwes;
                gets[y] += xOwes;
                pays[y] += yOwes;
                gets[x] += yOwes;
                gross += xOwes + yOwes;
            }
        }
        _close(id);
        _net(id, 3);
        uint256 net;
        for (uint256 i; i < n; ++i) {
            assertEq(_netPayable(id, i), pays[i] > gets[i] ? pays[i] - gets[i] : 0);
            assertEq(_netReceivable(id, i), gets[i] > pays[i] ? gets[i] - pays[i] : 0);
            net += pays[i] > gets[i] ? pays[i] - gets[i] : 0;
        }
        assertEq(plaintextOf(clearing.getCycle(id).gross), gross);
        assertEq(plaintextOf(clearing.getCycle(id).net), net);
        assertEq(plaintextOf(clearing.getCycle(id).cancelled), gross - net);
    }

    function test_participantLimits() public {
        address[] memory three = new address[](3);
        vm.expectRevert(abi.encodeWithSelector(ScrittaClearing.InvalidParticipantCount.selector, 3));
        clearing.openCycle(three, 1, 1, 1);
        address[] memory many = new address[](21);
        vm.expectRevert(abi.encodeWithSelector(ScrittaClearing.InvalidParticipantCount.selector, 21));
        clearing.openCycle(many, 1, 1, 1);
    }
}

/// Submissions end at the deadline, or earlier only when every invited company agrees.
contract EarlyCloseTest is ClearingBase {
    uint256 internal id;

    function setUp() public override {
        super.setUp();
        id = _open(4);
    }

    function _ready(uint256 who) internal {
        vm.prank(party[who]);
        clearing.signalReady(id);
    }

    function _closeIsTooEarly(address caller) internal {
        uint256 deadline = clearing.getCycle(id).submitDeadline;
        vm.expectRevert(abi.encodeWithSelector(ScrittaClearing.TooEarly.selector, id, deadline + 1));
        vm.prank(caller);
        clearing.closeSubmissions(id);
    }

    function test_operatorCannotCloseEarly() public {
        _closeIsTooEarly(operator);
        for (uint256 i; i < 3; ++i) _ready(i);
        _closeIsTooEarly(operator); // one company is still not ready
        vm.warp(clearing.getCycle(id).submitDeadline);
        _closeIsTooEarly(operator);
        vm.warp(block.timestamp + 1);
        vm.prank(outsider);
        clearing.closeSubmissions(id);
        assertEq(_phase(id), uint8(ScrittaClearing.Phase.Netting));
    }

    function test_anyoneCanCloseWhenAllAreReady() public {
        for (uint256 i; i < 4; ++i) _ready(i);
        vm.prank(outsider);
        clearing.closeSubmissions(id);
        assertEq(_phase(id), uint8(ScrittaClearing.Phase.Netting));
    }

    /// Four ready companies cannot shut out a fifth that was invited and has not joined yet.
    function test_invitedCompanyThatHasNotJoinedBlocksEarlyClose() public {
        address[] memory invited = new address[](5);
        for (uint256 i; i < 4; ++i) invited[i] = party[i];
        invited[4] = outsider;
        vm.prank(operator);
        id = clearing.openCycle(invited, 1 days, 1 days, 1 days);
        for (uint256 i; i < 4; ++i) {
            vm.prank(party[i]);
            clearing.join(id);
            _ready(i);
        }
        _closeIsTooEarly(operator);
    }

    function test_everyChangeToAnEntryClearsBothSignals() public {
        _ready(0);
        _ready(1);
        _ready(2);
        uint256 entry = _submit(id, 0, 1, 10, 0);
        _expectReady(false, false);
        assertTrue(clearing.isReady(id, party[2]), "a company outside the pair keeps its signal");
        _ready(0);
        _ready(1);
        _confirm(id, entry, 1, 0, 11);
        _expectReady(false, false);
        _ready(0);
        _ready(1);
        assertFalse(_resolve(id, entry));
        _expectReady(false, false);
        entry = _submit(id, 0, 1, 10, 0);
        _ready(0);
        _ready(1);
        vm.prank(party[1]);
        clearing.rejectPair(id, entry);
        _expectReady(false, false);
        assertEq(clearing.getCycle(id).readyCount, 1);
    }

    function _expectReady(bool a, bool b) internal view {
        assertEq(clearing.isReady(id, party[0]), a);
        assertEq(clearing.isReady(id, party[1]), b);
    }

    function test_agreedMatchKeepsTheSignals() public {
        uint256 entry = _submit(id, 0, 1, 10, 0);
        _confirm(id, entry, 1, 0, 10);
        _ready(0);
        _ready(1);
        assertTrue(_resolve(id, entry));
        _expectReady(true, true);
    }

    function test_readySignalRules() public {
        _ready(0);
        vm.expectRevert(abi.encodeWithSelector(ScrittaClearing.AlreadyReady.selector, id, party[0]));
        _ready(0);
        vm.expectRevert(abi.encodeWithSelector(ScrittaNetting.NotParticipant.selector, outsider));
        vm.prank(outsider);
        clearing.signalReady(id);
    }
}

contract SealedTotalsTest is ClearingBase {
    function _receipt(uint256 id) internal returns (bytes memory proof) {
        ScrittaClearing.CycleView memory c = clearing.getCycle(id);
        bytes32[] memory handles = new bytes32[](3);
        handles[0] = euint64.unwrap(c.gross);
        handles[1] = euint64.unwrap(c.cancelled);
        handles[2] = euint64.unwrap(c.net);
        (, proof) = decryptPublicWithSignatures(handles);
    }

    function test_defaultIsPublicTotals() public {
        _open(4);
        vm.prank(operator);
        uint256 id = clearing.openCycle(party, 1, 1, 1);
        assertTrue(clearing.getCycle(id).revealTotals);
    }

    /// The cycle settles as usual and nobody can open the totals, not even the companies.
    function test_sealedTotalsStayEncryptedForEveryone() public {
        uint256 id = _open(4, false);
        _settleScenario(id);
        ScrittaClearing.CycleView memory c = clearing.getCycle(id);
        assertEq(uint8(c.phase), uint8(ScrittaClearing.Phase.Settled));
        assertEq(_balance(2), 15_000 * USDC);
        assertEq(clearing.settledCycles(), 1);
        assertEq(c.receiptBlock, block.number);
        euint64[3] memory totals = [c.gross, c.cancelled, c.net];
        for (uint256 k; k < 3; ++k) {
            assertFalse(_isPublic(totals[k]));
            assertFalse(_canDecrypt(totals[k], outsiderKey));
            for (uint256 i; i < 4; ++i) assertFalse(_canDecrypt(totals[k], partyKey[i]));
        }
        vm.expectRevert(abi.encodeWithSelector(ScrittaClearing.TotalsSealed.selector, id));
        clearing.verifyReceipt(id, 120_000 * USDC, 105_000 * USDC, 15_000 * USDC, "");
    }

    function test_publicTotalsOpenAfterSettlement() public {
        uint256 id = _open(4, true);
        _settleScenario(id);
        clearing.verifyReceipt(id, 120_000 * USDC, 105_000 * USDC, 15_000 * USDC, _receipt(id));
        assertTrue(clearing.getCycle(id).totalsVerified);
    }
}

contract AuditorViewTest is ClearingBase {
    uint256 internal id;
    address internal auditor;
    uint256 internal auditorKey;

    function setUp() public override {
        super.setUp();
        (auditor, auditorKey) = makeAddrAndKey("auditor");
        id = _open(4);
        _scenario(id);
        _close(id);
    }

    function _grant(uint256 who) internal {
        vm.prank(party[who]);
        clearing.grantAuditorView(id, auditor);
    }

    /// The auditor of A reads A's net and nothing else in the whole cycle.
    function test_auditorReadsOnlyTheGrantersNet() public {
        _net(id, 100);
        assertFalse(_canDecrypt(clearing.getPosition(id, party[0]).netPayable, auditorKey));
        vm.expectEmit(address(clearing));
        emit ScrittaClearing.AuditorViewGranted(id, party[0], auditor);
        _grant(0);
        for (uint256 i; i < 4; ++i) {
            ScrittaClearing.PositionView memory p = clearing.getPosition(id, party[i]);
            assertEq(_canDecrypt(p.netPayable, auditorKey), i == 0);
            assertEq(_canDecrypt(p.netReceivable, auditorKey), i == 0);
            assertFalse(_canDecrypt(p.payables, auditorKey), "gross sums stay private");
            assertFalse(_canDecrypt(p.receivables, auditorKey), "gross sums stay private");
            assertFalse(_isPublic(p.netPayable));
        }
        assertEq(decrypt(clearing.getPosition(id, party[0]).netPayable, address(clearing), auditorKey), 5_000 * USDC);
        for (uint256 entry; entry < 6; ++entry) {
            ScrittaClearing.EntryView memory e = clearing.getEntry(id, entry);
            assertFalse(_canDecrypt(e.lowOwes, auditorKey), "pair entries stay private");
            assertFalse(_canDecrypt(e.highOwes, auditorKey), "pair entries stay private");
        }
        ScrittaClearing.CycleView memory c = clearing.getCycle(id);
        assertFalse(_canDecrypt(c.gross, auditorKey));
        assertFalse(_canDecrypt(c.net, auditorKey));
    }

    function test_auditorViewNeedsAFinishedNetting() public {
        vm.expectRevert(
            abi.encodeWithSelector(ScrittaClearing.WrongPhase.selector, id, ScrittaClearing.Phase.Netting)
        );
        _grant(0);
        _net(id, 100);
        _grant(0);
    }

    function test_onlyParticipantsGrantAndOnlyForThemselves() public {
        _net(id, 100);
        vm.expectRevert(abi.encodeWithSelector(ScrittaNetting.NotParticipant.selector, outsider));
        vm.prank(outsider);
        clearing.grantAuditorView(id, auditor);
        vm.expectRevert(ScrittaClearing.InvalidAuditor.selector);
        vm.prank(party[0]);
        clearing.grantAuditorView(id, address(0));
    }

    function test_auditorCannotAct() public {
        _net(id, 100);
        _grant(0);
        vm.warp(clearing.getCycle(id).exitTime);
        vm.expectRevert(abi.encodeWithSelector(ScrittaClearing.NothingToWithdraw.selector, id, auditor));
        vm.prank(auditor);
        clearing.withdrawDeposit(id);
        vm.expectRevert(abi.encodeWithSelector(ScrittaNetting.NotParticipant.selector, auditor));
        vm.prank(auditor);
        clearing.grantAuditorView(id, outsider);
    }
}
