// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {euint64, externalEuint64} from "encrypted-types/EncryptedTypes.sol";
import {ClearingBase} from "../ClearingBase.sol";
import {ScrittaClearing} from "../../src/ScrittaClearing.sol";
import {IERC7984Minimal} from "../../src/interfaces/IERC7984Minimal.sol";

interface IUsdcMock {
    function mint(address to, uint256 amount) external;
    function approve(address spender, uint256 amount) external returns (bool);
    function balanceOf(address account) external view returns (uint256);
}

interface IWrapper {
    function wrap(address to, uint256 amount) external returns (bytes32);
    function confidentialTotalSupply() external view returns (euint64);
}

/// The full cycle against the real cUSDCMock bytecode and storage on a BSC Testnet fork.
/// Run with SCRITTA_FORK=1. Skipped by default because it needs a network.
contract LiveTokenForkTest is ClearingBase {
    address internal constant CUSDC = 0xbD875FBC6048461f703691793049Da082CeF9e78;
    address internal constant USDC_MOCK = 0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC;
    bool internal forked;

    function setUp() public override {
        super.setUp();
        if (!vm.envOr("SCRITTA_FORK", false)) return;
        // Set SCRITTA_FORK_BLOCK to a recent block to serve reruns from the local cache.
        uint256 pinned = vm.envOr("SCRITTA_FORK_BLOCK", uint256(0));
        if (pinned == 0) fhevm.createSelectFork(getFhevmChain("testnet", "bnb_smart_chain_testnet"));
        else fhevm.createSelectFork(getFhevmChain("testnet", "bnb_smart_chain_testnet"), pinned);
        // The supply was encrypted before the fork. Its value is the USDC held by the wrapper (rate 1).
        // forge-lint: disable-next-line(unsafe-typecast)
        forkUnknown(IWrapper(CUSDC).confidentialTotalSupply(), uint64(IUsdcMock(USDC_MOCK).balanceOf(CUSDC)));
        token = IERC7984Minimal(CUSDC);
        clearing = new ScrittaClearing(token, false);
        forked = true;
    }

    function _fund(uint256 id, uint256 who, uint64 amount) internal {
        address account = party[who];
        IUsdcMock(USDC_MOCK).mint(account, 20_000 * USDC);
        vm.startPrank(account);
        IUsdcMock(USDC_MOCK).approve(CUSDC, 20_000 * USDC);
        IWrapper(CUSDC).wrap(account, 20_000 * USDC);
        token.setOperator(address(clearing), uint48(block.timestamp + 1 hours));
        vm.stopPrank();
        (externalEuint64 v, bytes memory proof) = encryptUint64(amount, address(clearing), account);
        vm.prank(account);
        clearing.deposit(id, v, proof);
    }

    function test_fork_fullCycleWithRealToken() public {
        _fullCycle(true);
    }

    function test_fork_sealedTotalsWithRealToken() public {
        _fullCycle(false);
    }

    /// Ready signals close the books, and the auditor of A reads A's net and not C's.
    function _fullCycle(bool revealTotals) internal {
        vm.skip(!forked);
        disableHCULimits(); // the whole test is one transaction, the live script measures real ones
        address[] memory three = new address[](3);
        vm.expectRevert(abi.encodeWithSelector(ScrittaClearing.InvalidParticipantCount.selector, 3));
        clearing.openCycle(three, 1, 1, 1);
        uint256 id = _open(4, revealTotals);
        _scenario(id);
        uint256 deadline = clearing.getCycle(id).submitDeadline;
        vm.expectRevert(abi.encodeWithSelector(ScrittaClearing.TooEarly.selector, id, deadline + 1));
        vm.prank(operator);
        clearing.closeSubmissions(id);
        _close(id);
        _net(id, 100);
        vm.prank(party[0]);
        clearing.grantAuditorView(id, outsider);
        assertEq(decrypt(clearing.getPosition(id, party[0]).netPayable, address(clearing), outsiderKey), 5_000 * USDC);
        assertFalse(_canDecrypt(clearing.getPosition(id, party[2]).netReceivable, outsiderKey));
        _fund(id, 0, 5_000 * USDC);
        _fund(id, 1, 10_000 * USDC);
        _fund(id, 2, 0);
        _fund(id, 3, 0);
        assertTrue(_requestAndFinalize(id));
        clearing.settle(id, 0, 4);
        assertEq(_balance(0), 15_000 * USDC);
        assertEq(_balance(1), 10_000 * USDC);
        assertEq(_balance(2), 35_000 * USDC);
        assertEq(_balance(3), 20_000 * USDC);
        assertEq(_phase(id), uint8(ScrittaClearing.Phase.Settled));
        assertEq(_isPublic(clearing.getCycle(id).gross), revealTotals);
    }
}
