// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {ClearingBase} from "../ClearingBase.sol";
import {ScrittaClearing} from "../../src/ScrittaClearing.sol";
import {IERC7984Minimal} from "../../src/interfaces/IERC7984Minimal.sol";
import {IERC20Decimals} from "../../src/interfaces/IERC7984WrapperMinimal.sol";
import {MockWrapper} from "../mocks/MockWrapper.sol";
import {MockConfidentialToken} from "../mocks/MockConfidentialToken.sol";

interface IERC20Min {
    function approve(address spender, uint256 amount) external returns (bool);
    function balanceOf(address account) external view returns (uint256);
}

/// The whole cycle on a local copy of BSC mainnet, against the real USDT and USDC contracts and
/// Zama's real mainnet addresses. Nothing is sent to mainnet: a fork only reads it.
/// Run with SCRITTA_FORK=1. The confidential wrapper is a stand-in, see MockWrapper.
contract MainnetSwitchForkTest is ClearingBase {
    address internal constant USDT = 0x55d398326f99059fF775485246999027B3197955;
    address internal constant USDC_BSC = 0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d;

    function setUp() public override {
        super.setUp();
        vm.skip(!vm.envOr("SCRITTA_FORK", false));
        fhevm.createSelectFork(getFhevmChain("mainnet", "bnb_smart_chain"));
        disableHCULimits();
    }

    function test_fork_mainnetSwitchWithRealUsdt() public {
        _cycleWith(USDT);
    }

    function test_fork_mainnetSwitchWithRealUsdc() public {
        _cycleWith(USDC_BSC);
    }

    function _cycleWith(address underlying) internal {
        assertEq(block.chainid, 56);
        assertEq(IERC20Decimals(underlying).decimals(), 18);
        MockWrapper wrapper = new MockWrapper(underlying, 1e12, 6);
        MockWrapper wrongRate = new MockWrapper(underlying, 1, 6);
        token = IERC7984Minimal(address(wrapper));
        vm.expectRevert(abi.encodeWithSelector(ScrittaClearing.TestnetOnly.selector, 56));
        new ScrittaClearing(token, false);
        vm.expectRevert(abi.encodeWithSelector(ScrittaClearing.UnsupportedToken.selector, 18, 6, 1));
        new ScrittaClearing(IERC7984Minimal(address(wrongRate)), true);
        clearing = new ScrittaClearing(token, true);

        uint256 id = _open(4);
        // 10,000 real-contract tokens wrap into exactly 10,000 confidential ones, 18 to 6 decimals.
        deal(underlying, party[1], 10_000 ether);
        vm.startPrank(party[1]);
        IERC20Min(underlying).approve(address(wrapper), 10_000 ether);
        wrapper.wrap(party[1], 10_000 * USDC);
        vm.stopPrank();
        assertEq(IERC20Min(underlying).balanceOf(address(wrapper)), 10_000 ether);
        assertEq(_balance(1), 10_000 * USDC);
        _settleScenario(id);
        assertEq(_balance(2), 15_000 * USDC);
        assertEq(_phase(id), uint8(ScrittaClearing.Phase.Settled));
    }
}
