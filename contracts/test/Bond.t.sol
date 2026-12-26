// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {ebool, externalEuint64} from "encrypted-types/EncryptedTypes.sol";
import {LibPlaintexts, Plaintexts} from "@fhevm/forge/LibPlaintexts.sol";
import {ClearingBase} from "./ClearingBase.sol";
import {ScrittaClearing} from "../src/ScrittaClearing.sol";
import {ScrittaNetting} from "../src/ScrittaNetting.sol";

/// Joins through a contract, and misbehaves when its bond comes back.
contract BadReceiver {
    ScrittaClearing internal immutable CLEARING;
    uint256 internal id;
    bool internal reenter;

    constructor(ScrittaClearing clearing) payable {
        CLEARING = clearing;
    }

    function join(uint256 cycleId, uint256 bond, bool reenter_) external {
        (id, reenter) = (cycleId, reenter_);
        CLEARING.join{value: bond}(cycleId);
    }

    function leave() external {
        CLEARING.withdrawBond(id);
    }

    receive() external payable {
        require(reenter, "no thanks");
        CLEARING.withdrawBond(id);
    }
}

contract BondTest is ClearingBase {
    uint96 internal constant BOND = 0.001 ether;
    uint256 internal id;

    function _bonded() internal {
        id = _open(4, true, BOND);
    }

    function _toFunding() internal {
        _bonded();
        _scenario(id); // A pays 5,000 and B pays 10,000
        _close(id);
        _net(id, 100);
    }

    /// A deposits `a` and B deposits `b`, whole cUSDC. C and D deposit zero. Ends at the funding bit.
    function _fund(uint64 a, uint64 b) internal returns (bool funded) {
        _toFunding();
        _deposit(id, 0, a * USDC);
        _deposit(id, 1, b * USDC);
        _deposit(id, 2, 0);
        _deposit(id, 3, 0);
        return _requestAndFinalize(id);
    }

    function _shortfall() internal returns (bool[] memory covered, bytes memory proof) {
        bytes32[] memory handles = new bytes32[](party.length);
        for (uint256 i; i < handles.length; ++i) {
            (,, ebool bit) = clearing.getBond(id, party[i]);
            handles[i] = ebool.unwrap(bit);
        }
        Plaintexts memory clear;
        (clear, proof) = decryptPublicWithSignatures(handles);
        covered = new bool[](handles.length);
        for (uint256 i; i < handles.length; ++i) covered[i] = LibPlaintexts.boolAt(clear, i);
    }

    function _resolveShortfall() internal {
        (bool[] memory covered, bytes memory proof) = _shortfall();
        clearing.resolveShortfall(id, covered, proof);
    }

    function _withdraw(uint256 who) internal returns (uint256 got) {
        got = party[who].balance;
        vm.prank(party[who]);
        clearing.withdrawBond(id);
        got = party[who].balance - got;
    }

    function openBit(ebool bit) external returns (bool value) {
        (value,) = decryptPublicWithSignatures(bit);
    }

    function _bitIsPublic(uint256 who) internal returns (bool ok) {
        (,, ebool bit) = clearing.getBond(id, party[who]);
        (ok,) = address(this).call(abi.encodeCall(this.openBit, (bit)));
    }

    // ---------------------------------------------------------------- posting

    function test_joinNeedsExactlyTheBond() public {
        _bonded();
        assertEq(address(clearing).balance, 4 * uint256(BOND));
        assertEq(clearing.getCycle(id).bond, BOND);
        vm.prank(operator);
        id = clearing.openCycle(party, 1 days, 1 days, 1 days, true, BOND);
        uint256[3] memory wrong = [uint256(0), BOND - 1, BOND + 1];
        for (uint256 i; i < 3; ++i) {
            hoax(party[0], wrong[i]);
            vm.expectRevert(abi.encodeWithSelector(ScrittaClearing.WrongBond.selector, id, BOND));
            clearing.join{value: wrong[i]}(id);
        }
        hoax(party[0], BOND);
        vm.expectEmit(address(clearing));
        emit ScrittaClearing.BondPosted(id, party[0], BOND);
        clearing.join{value: BOND}(id);
        (bool bonded,,) = clearing.getBond(id, party[0]);
        assertTrue(bonded);
    }

    function test_cyclesWithoutABondTakeNoMoney() public {
        _open(4);
        vm.prank(operator);
        id = clearing.openCycle(party, 1 days, 1 days, 1 days);
        hoax(party[0], 1);
        vm.expectRevert(abi.encodeWithSelector(ScrittaClearing.WrongBond.selector, id, 0));
        clearing.join{value: 1}(id);
    }

    // ---------------------------------------------------------------- settled and expired

    function test_bondComesBackAfterSettlementOnce() public {
        assertTrue(_fund(5_000, 10_000));
        vm.expectRevert(
            abi.encodeWithSelector(ScrittaClearing.WrongPhase.selector, id, ScrittaClearing.Phase.Settling)
        );
        vm.prank(party[0]);
        clearing.withdrawBond(id);
        clearing.settle(id, 0, 4);
        for (uint256 i; i < 4; ++i) {
            assertFalse(_bitIsPublic(i), "a settled cycle never opens who was short");
            assertEq(_withdraw(i), BOND);
        }
        assertEq(address(clearing).balance, 0);
        vm.expectRevert(abi.encodeWithSelector(ScrittaClearing.NoBond.selector, id, party[0]));
        vm.prank(party[0]);
        clearing.withdrawBond(id);
        vm.expectRevert(abi.encodeWithSelector(ScrittaClearing.NoBond.selector, id, outsider));
        vm.prank(outsider);
        clearing.withdrawBond(id);
    }

    /// A company that never deposited can end the cycle alone, with only its bond in it.
    function test_bondComesBackAfterExpiryWithoutAnyoneElse() public {
        _bonded();
        uint256 exitTime = clearing.getCycle(id).exitTime;
        vm.expectRevert(abi.encodeWithSelector(ScrittaClearing.TooEarly.selector, id, exitTime));
        vm.prank(party[3]);
        clearing.withdrawBond(id);
        vm.warp(exitTime);
        for (uint256 i = 4; i != 0; --i) assertEq(_withdraw(i - 1), BOND);
        assertEq(_phase(id), uint8(ScrittaClearing.Phase.Expired));
        assertEq(address(clearing).balance, 0);
    }

    // ---------------------------------------------------------------- refused

    function test_onlyTheShortCompanyLosesItsBond() public {
        assertFalse(_fund(4_999, 10_000));
        uint256 release = clearing.getCycle(id).bondRelease;
        vm.expectRevert(abi.encodeWithSelector(ScrittaClearing.TooEarly.selector, id, release));
        vm.prank(party[1]);
        clearing.withdrawBond(id);
        (bool[] memory covered, bytes memory proof) = _shortfall();
        vm.expectEmit(address(clearing));
        emit ScrittaClearing.BondForfeited(id, party[0]);
        clearing.resolveShortfall(id, covered, proof);

        vm.expectRevert(abi.encodeWithSelector(ScrittaClearing.BondLost.selector, id, party[0]));
        vm.prank(party[0]);
        clearing.withdrawBond(id);
        uint256 share = uint256(BOND) / 3;
        for (uint256 i = 1; i < 4; ++i) assertEq(_withdraw(i), BOND + share);
        assertLe(address(clearing).balance, 2, "only the rounding rest stays");
        // Losing the bond does not touch the cUSDC deposit.
        vm.prank(party[0]);
        clearing.withdrawDeposit(id);
        assertEq(_balance(0), 4_999 * USDC);
        // The amounts behind the bit stay private.
        assertFalse(_isPublic(clearing.getPosition(id, party[0]).netPayable));
    }

    function test_refusalWithoutABondNeverSaysWhoWasShort() public {
        id = _open(4);
        _scenario(id);
        _close(id);
        _net(id, 100);
        for (uint256 i; i < 4; ++i) _deposit(id, i, 0);
        assertFalse(_requestAndFinalize(id));
        for (uint256 i; i < 4; ++i) {
            (,, ebool bit) = clearing.getBond(id, party[i]);
            assertEq(ebool.unwrap(bit), 0);
        }
        vm.expectRevert(abi.encodeWithSelector(ScrittaClearing.ShortfallNotOpen.selector, id));
        clearing.resolveShortfall(id, new bool[](4), "");
    }

    function test_shortfallCannotBeForgedOrRepeated() public {
        assertFalse(_fund(0, 10_000));
        (bool[] memory covered, bytes memory proof) = _shortfall();
        vm.expectRevert(ScrittaNetting.LengthMismatch.selector);
        clearing.resolveShortfall(id, new bool[](3), proof);
        (covered[0], covered[1]) = (true, false); // A blames B
        vm.expectRevert();
        clearing.resolveShortfall(id, covered, proof);
        (covered[0], covered[1]) = (false, true);
        clearing.resolveShortfall(id, covered, proof);
        vm.expectRevert(abi.encodeWithSelector(ScrittaClearing.ShortfallNotOpen.selector, id));
        clearing.resolveShortfall(id, covered, proof);
    }

    /// A silent KMS cannot keep the bonds. Once they are free, a late answer cannot take them back.
    function test_bondsGoBackWhenTheKmsStaysSilent() public {
        assertFalse(_fund(0, 10_000));
        (bool[] memory covered, bytes memory proof) = _shortfall();
        vm.warp(clearing.getCycle(id).bondRelease);
        vm.expectRevert(abi.encodeWithSelector(ScrittaClearing.ShortfallNotOpen.selector, id));
        clearing.resolveShortfall(id, covered, proof);
        for (uint256 i; i < 4; ++i) assertEq(_withdraw(i), BOND);
        assertEq(address(clearing).balance, 0);
    }

    /// With a bond at stake the operator could rush a company that deposited before it knew its net.
    function test_operatorCannotRushACompanyIntoLosingItsBond() public {
        _bonded();
        _scenario(id);
        for (uint256 i; i < 4; ++i) _deposit(id, i, 0);
        _close(id);
        _net(id, 100);
        vm.expectRevert(abi.encodeWithSelector(ScrittaClearing.DepositMissing.selector, id, party[0]));
        vm.prank(operator);
        clearing.requestSettlement(id);
        _deposit(id, 0, 5_000 * USDC);
        _deposit(id, 1, 10_000 * USDC);
        _deposit(id, 2, 0);
        _deposit(id, 3, 0);
        assertTrue(_requestAndFinalize(id));
    }

    // ---------------------------------------------------------------- money safety

    function _withReceiver(bool reenter) internal returns (BadReceiver bad) {
        bad = new BadReceiver{value: BOND}(clearing);
        _open(4);
        party[0] = address(bad);
        vm.prank(operator);
        id = clearing.openCycle(party, 1 days, 1 days, 1 days, true, BOND);
        bad.join(id, BOND, reenter);
        for (uint256 i = 1; i < 4; ++i) {
            hoax(party[i], BOND);
            clearing.join{value: BOND}(id);
        }
        vm.warp(clearing.getCycle(id).exitTime);
    }

    function test_reenteringCannotTakeASecondBond() public {
        BadReceiver bad = _withReceiver(true);
        vm.expectRevert(ScrittaClearing.BondTransferFailed.selector);
        bad.leave();
        for (uint256 i = 1; i < 4; ++i) assertEq(_withdraw(i), BOND, "nobody else is blocked");
        assertEq(address(clearing).balance, BOND);
    }

    function test_aReceiverThatRefusesMoneyBlocksOnlyItself() public {
        BadReceiver bad = _withReceiver(false);
        vm.expectRevert(ScrittaClearing.BondTransferFailed.selector);
        bad.leave();
        for (uint256 i = 1; i < 4; ++i) assertEq(_withdraw(i), BOND);
    }

    /// Whatever A and B deposit, exactly the companies below their net lose, and payouts add up.
    /// forge-config: default.fuzz.runs = 48
    function testFuzz_bondsAddUp(uint64 a, uint64 b, uint96 other) public {
        a = uint64(bound(a, 0, 10_000));
        b = uint64(bound(b, 0, 20_000));
        // Bonds of another cycle sit in the same contract and must stay there.
        address[] memory others = new address[](4);
        for (uint160 i; i < 4; ++i) others[i] = address(0xb0b0 + i);
        other = uint96(bound(other, 1, 1 ether));
        uint256 second = clearing.openCycle(others, 1 days, 1 days, 1 days, true, other);
        hoax(others[0], other);
        clearing.join{value: other}(second);

        bool funded = _fund(a, b);
        assertEq(funded, a >= 5_000 && b >= 10_000);
        if (funded) clearing.settle(id, 0, 4);
        else _resolveShortfall();
        uint256 paid;
        for (uint256 i; i < 4; ++i) {
            bool short = (i == 0 && a < 5_000) || (i == 1 && b < 10_000);
            (, bool isShort,) = clearing.getBond(id, party[i]);
            assertEq(isShort, short);
            if (!short) paid += _withdraw(i);
        }
        assertLe(paid, 4 * uint256(BOND));
        assertGe(paid + 3, 4 * uint256(BOND));
        assertEq(address(clearing).balance, other + 4 * uint256(BOND) - paid);
    }
}

contract NetProofTest is ClearingBase {
    uint256 internal id;

    function _settled() internal {
        id = _open(4);
        _settleScenario(id);
    }

    function _prove(uint256 who, uint64 cap) internal returns (bool holds) {
        vm.prank(party[who]);
        ebool bit = clearing.proveNetAtMost(id, cap);
        bytes memory proof;
        (holds, proof) = decryptPublicWithSignatures(bit);
        clearing.finalizeNetProof(id, party[who], cap, holds, proof);
    }

    /// B proves "at most 12,000". The world learns that one bit and never the 10,000.
    function test_capProofOpensOneBitOnly() public {
        _settled();
        assertTrue(_prove(1, 12_000 * USDC));
        (, bool opened, bool result) = clearing.getNetProof(id, party[1], 12_000 * USDC);
        assertTrue(opened && result);
        for (uint256 i; i < 4; ++i) {
            ScrittaClearing.PositionView memory p = clearing.getPosition(id, party[i]);
            assertFalse(_isPublic(p.netPayable));
            assertFalse(_isPublic(p.netReceivable));
            assertFalse(_canDecrypt(p.netPayable, outsiderKey));
        }
    }

    function test_capProofIsExactAtTheBoundary() public {
        _settled();
        assertTrue(_prove(0, 5_000 * USDC));
        assertFalse(_prove(0, 5_000 * USDC - 1));
        assertTrue(_prove(2, 0), "a company that only receives owes nothing");
        (, bool opened, bool result) = clearing.getNetProof(id, party[0], 5_000 * USDC - 1);
        assertTrue(opened && !result);
    }

    function test_onlyAParticipantProvesAndOnlyAfterSettlement() public {
        id = _open(4);
        _scenario(id);
        _close(id);
        _net(id, 100);
        vm.expectRevert(
            abi.encodeWithSelector(ScrittaClearing.WrongPhase.selector, id, ScrittaClearing.Phase.Funding)
        );
        vm.prank(party[0]);
        clearing.proveNetAtMost(id, 1);
        for (uint256 i; i < 4; ++i) _deposit(id, i, _netPayable(id, i));
        assertTrue(_requestAndFinalize(id));
        clearing.settle(id, 0, 4);
        vm.expectRevert(abi.encodeWithSelector(ScrittaNetting.NotParticipant.selector, outsider));
        vm.prank(outsider);
        clearing.proveNetAtMost(id, 1);
    }

    function test_capProofCannotBeForgedOrReplayed() public {
        _settled();
        vm.expectRevert(abi.encodeWithSelector(ScrittaClearing.NoCapProof.selector, id, party[0], uint64(9)));
        clearing.finalizeNetProof(id, party[0], 9, true, "");
        vm.prank(party[0]);
        ebool bit = clearing.proveNetAtMost(id, 9);
        (bool holds, bytes memory proof) = decryptPublicWithSignatures(bit);
        assertFalse(holds);
        vm.expectRevert();
        clearing.finalizeNetProof(id, party[0], 9, true, proof);
        vm.expectRevert(abi.encodeWithSelector(ScrittaClearing.NoCapProof.selector, id, party[1], uint64(9)));
        clearing.finalizeNetProof(id, party[1], 9, false, proof);
        clearing.finalizeNetProof(id, party[0], 9, false, proof);
        vm.expectRevert(abi.encodeWithSelector(ScrittaClearing.NoCapProof.selector, id, party[0], uint64(9)));
        clearing.finalizeNetProof(id, party[0], 9, false, proof);
        // Asking again returns the same bit and does not reset the recorded answer.
        vm.prank(party[0]);
        assertEq(ebool.unwrap(clearing.proveNetAtMost(id, 9)), ebool.unwrap(bit));
        (, bool opened,) = clearing.getNetProof(id, party[0], 9);
        assertTrue(opened);
    }

    /// forge-config: default.fuzz.runs = 48
    function testFuzz_capProofMatchesThePlainNet(uint64 cap, uint8 who) public {
        _settled();
        uint64[4] memory net = [5_000 * USDC, 10_000 * USDC, 0, 0];
        who = uint8(bound(who, 0, 3));
        assertEq(_prove(who, cap), net[who] <= cap);
        cap = uint64(bound(cap, 0, 20_000 * USDC));
        (, bool asked,) = clearing.getNetProof(id, party[who], cap);
        if (!asked) assertEq(_prove(who, cap), net[who] <= cap);
    }
}
