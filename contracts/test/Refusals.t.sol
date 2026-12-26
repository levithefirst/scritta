// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {ebool, euint64, externalEuint64} from "encrypted-types/EncryptedTypes.sol";
import {ClearingBase} from "./ClearingBase.sol";
import {ScrittaClearing} from "../src/ScrittaClearing.sol";
import {ScrittaNetting} from "../src/ScrittaNetting.sol";

/// Every guard of the clearing contract that no other test reaches.
contract ClearingRefusalsTest is ClearingBase {
    struct Pair {
        externalEuint64 a;
        externalEuint64 b;
        bytes proof;
    }

    /// Encrypted before vm.expectRevert, which watches the very next call.
    function _pair() internal returns (Pair memory e) {
        (e.a, e.b, e.proof) = _encryptTwo(0, 1, 0);
    }

    function _wrongPhase(uint256 id, ScrittaClearing.Phase phase) internal {
        vm.expectRevert(abi.encodeWithSelector(ScrittaClearing.WrongPhase.selector, id, phase));
    }

    function test_deploysOnTestnetsOnly() public {
        vm.chainId(56);
        vm.expectRevert(abi.encodeWithSelector(ScrittaClearing.TestnetOnly.selector, 56));
        new ScrittaClearing(token, false);
    }

    function test_openCycleRefusesBadWindowsAndDuplicates() public {
        _open(4);
        uint40 tooLong = uint40(clearing.MAX_WINDOW() + 1);
        uint40[3][6] memory windows = [
            [uint40(0), 1, 1],
            [uint40(1), 0, 1],
            [uint40(1), 1, 0],
            [tooLong, 1, 1],
            [uint40(1), tooLong, 1],
            [uint40(1), 1, tooLong]
        ];
        for (uint256 i; i < windows.length; ++i) {
            vm.expectRevert(ScrittaClearing.InvalidWindow.selector);
            clearing.openCycle(party, windows[i][0], windows[i][1], windows[i][2]);
        }
        party[3] = party[0];
        vm.expectRevert(abi.encodeWithSelector(ScrittaClearing.DuplicateInvite.selector, party[0]));
        clearing.openCycle(party, 1, 1, 1);
    }

    function test_joinOnceAndOnlyWhenInvited() public {
        uint256 id = _open(4);
        assertTrue(clearing.isInvited(id, party[0]));
        assertFalse(clearing.isInvited(id, outsider));
        vm.expectRevert(abi.encodeWithSelector(ScrittaNetting.AlreadyParticipant.selector, party[0]));
        vm.prank(party[0]);
        clearing.join(id);
    }

    /// The minimum counts the companies that joined, not only those that were invited.
    function test_booksOfThreeCannotClose() public {
        _open(4);
        vm.prank(operator);
        uint256 id = clearing.openCycle(party, 1, 1, 1);
        for (uint256 i; i < 3; ++i) {
            vm.prank(party[i]);
            clearing.join(id);
        }
        vm.warp(block.timestamp + 2);
        vm.expectRevert(abi.encodeWithSelector(ScrittaClearing.InvalidParticipantCount.selector, 3));
        clearing.closeSubmissions(id);
    }

    function test_entriesMoveForwardOnly() public {
        uint256 id = _open(4);
        vm.expectRevert(abi.encodeWithSelector(ScrittaNetting.UnknownEntry.selector, 0));
        vm.prank(party[0]);
        clearing.rejectPair(id, 0);

        uint256 entry = _submit(id, 0, 1, 10, 0);
        (uint256[] memory ids, bool[] memory results) = (new uint256[](1), new bool[](1));
        vm.expectRevert(ScrittaNetting.LengthMismatch.selector);
        clearing.resolveMatches(id, new uint256[](0), new bool[](0), "");
        vm.expectRevert(ScrittaNetting.LengthMismatch.selector);
        clearing.resolveMatches(id, ids, new bool[](2), "");
        vm.expectRevert(
            abi.encodeWithSelector(ScrittaNetting.MatchNotPending.selector, entry, ScrittaNetting.EntryStatus.Proposed)
        );
        clearing.resolveMatches(id, ids, results, "");

        _confirm(id, entry, 1, 0, 10);
        vm.expectRevert(
            abi.encodeWithSelector(
                ScrittaNetting.EntryNotOpen.selector, entry, ScrittaNetting.EntryStatus.AwaitingMatch
            )
        );
        vm.prank(party[0]);
        clearing.rejectPair(id, entry);
        assertTrue(_resolve(id, entry));
    }

    function test_oneCompanyCannotFloodACycle() public {
        uint256 id = _open(4);
        for (uint256 i; i < 64; ++i) {
            uint256 entry = _submit(id, 0, 1, 1, 0);
            vm.prank(party[1]);
            clearing.rejectPair(id, entry);
        }
        Pair memory e = _pair();
        vm.expectRevert(abi.encodeWithSelector(ScrittaNetting.TooManyProposals.selector, party[0]));
        vm.prank(party[0]);
        clearing.submitPair(id, party[1], e.a, e.b, e.proof);
    }

    function test_settledCyclesAreFinal() public {
        uint256 id = _open(4);
        _settleScenario(id);
        ScrittaClearing.Phase settled = ScrittaClearing.Phase.Settled;
        _wrongPhase(id, settled);
        vm.prank(party[0]);
        clearing.withdrawDeposit(id);
        _wrongPhase(id, settled);
        clearing.resolveMatches(id, new uint256[](1), new bool[](1), "");
        Pair memory e = _pair();
        _wrongPhase(id, settled);
        vm.prank(party[0]);
        clearing.deposit(id, e.a, e.proof);

        ScrittaClearing.CycleView memory c = clearing.getCycle(id);
        bytes32[] memory handles = new bytes32[](3);
        (handles[0], handles[1], handles[2]) =
        (euint64.unwrap(c.gross), euint64.unwrap(c.cancelled), euint64.unwrap(c.net));
        (, bytes memory proof) = decryptPublicWithSignatures(handles);
        clearing.verifyReceipt(id, 120_000 * USDC, 105_000 * USDC, 15_000 * USDC, proof);
        vm.expectRevert(abi.encodeWithSelector(ScrittaClearing.ReceiptAlreadyVerified.selector, id));
        clearing.verifyReceipt(id, 120_000 * USDC, 105_000 * USDC, 15_000 * USDC, proof);
    }
}

/// The library guards itself, so contracts that import it do not depend on ScrittaClearing's checks.
contract LibraryGuardsTest is ClearingBase {
    using ScrittaNetting for ScrittaNetting.Book;

    ScrittaNetting.Book private book;
    euint64 private none;

    // External, so vm.expectRevert sees a real call.
    function add(address who) external {
        book.addParticipant(who);
    }

    function propose(address a, address b) external {
        book.propose(a, b, none, none);
    }

    function confirm(uint256 id, address who) external returns (ebool) {
        return book.confirm(id, who, none, none);
    }

    function reject(uint256 id, address who) external {
        book.reject(id, who);
    }

    function close() external {
        book.close();
    }

    function step() external {
        book.step(1);
    }

    function test_libraryHoldsTwentyParties() public {
        for (uint160 i = 1; i <= 20; ++i) {
            this.add(address(i));
        }
        vm.expectRevert(ScrittaNetting.BookFull.selector);
        this.add(address(21));
    }

    function test_libraryRefusesChangesAfterClose() public {
        this.add(address(1));
        this.add(address(2));
        vm.expectRevert(ScrittaNetting.BookNotClosed.selector);
        this.step();
        this.close();
        bytes4 closed = ScrittaNetting.BookClosed.selector;
        vm.expectRevert(closed);
        this.add(address(3));
        vm.expectRevert(closed);
        this.propose(address(1), address(2));
        vm.expectRevert(closed);
        this.confirm(0, address(2));
        vm.expectRevert(closed);
        this.reject(0, address(2));
        vm.expectRevert(closed);
        this.close();
        book.netted = true;
        vm.expectRevert(ScrittaNetting.AlreadyNetted.selector);
        this.step();
    }
}
