// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {ebool, euint64, externalEuint64} from "encrypted-types/EncryptedTypes.sol";
import {FhevmHCUMeter} from "@fhevm/forge/IFhevm.sol";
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
        assertEq(clearing.refusedObligations(), 0);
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
        uint256 ob = _submit(id, 0, 1, 0, 50_000 * USDC);
        (externalEuint64 v, bytes memory proof) = encryptUint64(50_000 * USDC, address(clearing), party[0]);
        vm.expectRevert(abi.encodeWithSelector(ScrittaNetting.OnlyCounterpartyCanConfirm.selector, ob, party[0]));
        vm.prank(party[0]);
        clearing.confirmObligation(id, ob, v, proof);
    }

    function test_thirdPartyCannotConfirmOrPropose() public {
        uint256 ob = _submit(id, 0, 1, 0, 50_000 * USDC);
        (externalEuint64 v, bytes memory proof) = encryptUint64(50_000 * USDC, address(clearing), party[2]);
        vm.expectRevert(abi.encodeWithSelector(ScrittaNetting.NotPartyToObligation.selector, ob, party[2]));
        vm.prank(party[2]);
        clearing.confirmObligation(id, ob, v, proof);
        vm.expectRevert(abi.encodeWithSelector(ScrittaNetting.NotPartyToObligation.selector, 1, party[2]));
        vm.prank(party[2]);
        clearing.submitObligation(id, party[0], party[1], v, proof);
    }

    function test_unconfirmedClaimIsRefusedAtNettingAndCountsZero() public {
        uint256 ob = _submit(id, 0, 1, 0, 50_000 * USDC);
        _agree(id, 1, 2, 100 * USDC);
        _close(id);
        vm.expectEmit(address(clearing));
        emit ScrittaClearing.ObligationRefused(id, ob, ScrittaClearing.RefusalReason.NeverConfirmed);
        clearing.computeNetting(id, 100);
        assertEq(_netPayable(id, 1), 100 * USDC, "only the confirmed 100 counts");
        assertEq(_netReceivable(id, 0), 0);
        assertEq(plaintextOf(clearing.getCycle(id).gross), 100 * USDC);
        assertEq(clearing.refusedObligations(), 1);
    }

    function test_mismatchedAmountIsRefused() public {
        uint256 ob = _submit(id, 0, 1, 0, 50_000 * USDC);
        _confirm(id, ob, 1, 5_000 * USDC);
        assertFalse(_resolve(id, ob));
        ScrittaClearing.ObligationView memory o = clearing.getObligation(id, ob);
        assertEq(uint8(o.status), uint8(ScrittaNetting.EntryStatus.Refused));
        assertEq(plaintextOf(o.amount), 0, "a mismatch is worth zero");
        assertEq(clearing.refusedObligations(), 1);
        _agree(id, 1, 0, 5_000 * USDC); // the pair can be recorded again, correctly
    }

    function test_matchResultCannotBeForged() public {
        uint256 ob = _submit(id, 0, 1, 0, 50_000 * USDC);
        _confirm(id, ob, 1, 5_000 * USDC);
        (, bytes memory proof) = decryptPublicWithSignatures(clearing.getObligation(id, ob).matched);
        uint256[] memory ids = new uint256[](1);
        bool[] memory results = new bool[](1);
        ids[0] = ob;
        results[0] = true;
        vm.expectRevert();
        clearing.resolveMatches(id, ids, results, proof);
    }

    function test_resolvesManyMatchesWithOneProof() public {
        uint256 a = _submit(id, 0, 0, 1, 7);
        uint256 b = _submit(id, 1, 1, 2, 9);
        _confirm(id, a, 1, 7);
        _confirm(id, b, 2, 8);
        bytes32[] memory handles = new bytes32[](2);
        handles[0] = ebool.unwrap(clearing.getObligation(id, a).matched);
        handles[1] = ebool.unwrap(clearing.getObligation(id, b).matched);
        (, bytes memory proof) = decryptPublicWithSignatures(handles);
        uint256[] memory ids = new uint256[](2);
        bool[] memory results = new bool[](2);
        (ids[0], ids[1]) = (a, b);
        results[0] = true;
        clearing.resolveMatches(id, ids, results, proof);
        assertEq(clearing.getCycle(id).confirmedCount, 1);
        assertEq(clearing.refusedObligations(), 1);
    }

    function test_duplicateObligationIsRefused() public {
        _submit(id, 0, 0, 1, 10);
        (externalEuint64 v, bytes memory proof) = encryptUint64(10, address(clearing), party[1]);
        vm.expectRevert(abi.encodeWithSelector(ScrittaNetting.DuplicateObligation.selector, party[0], party[1]));
        vm.prank(party[1]);
        clearing.submitObligation(id, party[0], party[1], v, proof);
    }

    function test_selfObligationIsRefused() public {
        (externalEuint64 v, bytes memory proof) = encryptUint64(10, address(clearing), party[0]);
        vm.expectRevert(abi.encodeWithSelector(ScrittaNetting.SelfObligation.selector, party[0]));
        vm.prank(party[0]);
        clearing.submitObligation(id, party[0], party[0], v, proof);
    }

    function test_nettingWaitsForPendingMatches() public {
        uint256 ob = _submit(id, 0, 0, 1, 10);
        _confirm(id, ob, 1, 10);
        _close(id);
        vm.expectRevert(abi.encodeWithSelector(ScrittaNetting.MatchUnresolved.selector, ob));
        clearing.computeNetting(id, 100);
        assertTrue(_resolve(id, ob));
        _net(id, 100);
        assertEq(_netPayable(id, 0), 10);
    }

    function test_counterpartyCanRejectAndProposerCanWithdraw() public {
        uint256 ob = _submit(id, 0, 1, 0, 50_000 * USDC);
        vm.prank(party[1]);
        clearing.rejectObligation(id, ob);
        assertEq(clearing.refusedObligations(), 1);
        ob = _submit(id, 0, 1, 0, 1);
        vm.prank(party[0]);
        clearing.rejectObligation(id, ob);
        assertEq(clearing.refusedObligations(), 1, "own withdrawal is not a refused claim");
    }

    /// Without the cap, two agreed amounts could wrap a sum and mint receivables.
    function test_oversizedAmountCannotWrapTheBooks() public {
        uint256 ob = _submit(id, 0, 0, 1, type(uint64).max);
        _confirm(id, ob, 1, type(uint64).max);
        assertFalse(_resolve(id, ob));
        ob = _submit(id, 0, 0, 1, ScrittaNetting.MAX_OBLIGATION);
        _confirm(id, ob, 1, ScrittaNetting.MAX_OBLIGATION);
        assertTrue(_resolve(id, ob));
    }

    function test_onlyInvitedCanJoin() public {
        vm.expectRevert(abi.encodeWithSelector(ScrittaClearing.NotInvited.selector, id, outsider));
        vm.prank(outsider);
        clearing.join(id);
    }

    function test_noSubmissionsAfterDeadline() public {
        (externalEuint64 v, bytes memory proof) = encryptUint64(10, address(clearing), party[0]);
        vm.warp(block.timestamp + 1 days + 1);
        vm.expectRevert(abi.encodeWithSelector(ScrittaClearing.DeadlinePassed.selector, id));
        vm.prank(party[0]);
        clearing.submitObligation(id, party[0], party[1], v, proof);
    }

    /// Someone else's input proof cannot be replayed.
    function test_stolenInputProofIsRefused() public {
        (externalEuint64 v, bytes memory proof) = encryptUint64(10, address(clearing), party[0]);
        vm.expectRevert();
        vm.prank(party[1]);
        clearing.submitObligation(id, party[0], party[1], v, proof);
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

    function decryptAs(euint64 handle, uint256 key) external returns (uint64) {
        return decrypt(handle, address(clearing), key);
    }

    function openPublicly(euint64 handle) external returns (uint64) {
        return decryptPublic(handle);
    }

    function _canDecrypt(euint64 handle, uint256 key) internal returns (bool ok) {
        (ok,) = address(this).call(abi.encodeCall(this.decryptAs, (handle, key)));
    }

    function _isPublic(euint64 handle) internal returns (bool ok) {
        (ok,) = address(this).call(abi.encodeCall(this.openPublicly, (handle)));
    }

    function test_onlyTheTwoSidesReadAnObligation() public {
        for (uint256 ob; ob < 8; ++ob) {
            ScrittaClearing.ObligationView memory o = clearing.getObligation(id, ob);
            for (uint256 i; i < 4; ++i) {
                bool isSide = party[i] == o.debtor || party[i] == o.creditor;
                assertEq(_canDecrypt(o.amount, partyKey[i]), isSide);
            }
            assertFalse(_canDecrypt(o.amount, outsiderKey));
            assertFalse(_isPublic(o.amount));
        }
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
        uint256 n = 3 + seed % 4;
        uint256 id = _open(n);
        uint256[] memory pays = new uint256[](n);
        uint256[] memory gets = new uint256[](n);
        uint256 gross;
        for (uint256 d; d < n; ++d) {
            uint256 c = (d + 1 + uint256(keccak256(abi.encode(seed, d))) % (n - 1)) % n;
            uint64 amount = uint64(uint256(keccak256(abi.encode(seed, d, "amount"))) % ScrittaNetting.MAX_OBLIGATION);
            _agree(id, d, c, amount);
            pays[d] += amount;
            gets[c] += amount;
            gross += amount;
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
        address[] memory two = new address[](2);
        vm.expectRevert(abi.encodeWithSelector(ScrittaClearing.InvalidParticipantCount.selector, 2));
        clearing.openCycle(two, 1, 1, 1);
        address[] memory many = new address[](21);
        vm.expectRevert(abi.encodeWithSelector(ScrittaClearing.InvalidParticipantCount.selector, 21));
        clearing.openCycle(many, 1, 1, 1);
    }
}
