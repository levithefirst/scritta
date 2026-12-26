// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {ClearingBase} from "./ClearingBase.sol";
import {ScrittaClearing} from "../src/ScrittaClearing.sol";
import {IERC7984Minimal} from "../src/interfaces/IERC7984Minimal.sol";
import {MockWrapper} from "./mocks/MockWrapper.sol";

contract Decimals {
    uint8 public immutable decimals;

    constructor(uint8 decimals_) {
        decimals = decimals_;
    }
}

/// The rules of the mainnet switch, without a network. The fork test runs them on BSC's real tokens.
contract MainnetSwitchTest is ClearingBase {
    function _wrapper(uint8 underlying, uint256 rate, uint8 decimals) internal returns (IERC7984Minimal) {
        return IERC7984Minimal(address(new MockWrapper(address(new Decimals(underlying)), rate, decimals)));
    }

    function test_mainnetNeedsTheSwitchAndAnEighteenDecimalToken() public {
        IERC7984Minimal good = _wrapper(18, 1e12, 6);
        IERC7984Minimal[3] memory bad = [_wrapper(6, 1, 6), _wrapper(18, 1e12, 18), _wrapper(18, 1e9, 6)];
        vm.chainId(56);
        vm.expectRevert(abi.encodeWithSelector(ScrittaClearing.TestnetOnly.selector, 56));
        new ScrittaClearing(good, false);
        vm.expectRevert(abi.encodeWithSelector(ScrittaClearing.UnsupportedToken.selector, 6, 6, 1));
        new ScrittaClearing(bad[0], true);
        vm.expectRevert(abi.encodeWithSelector(ScrittaClearing.UnsupportedToken.selector, 18, 18, 1e12));
        new ScrittaClearing(bad[1], true);
        vm.expectRevert(abi.encodeWithSelector(ScrittaClearing.UnsupportedToken.selector, 18, 6, 1e9));
        new ScrittaClearing(bad[2], true);
        assertEq(address(new ScrittaClearing(good, true).token()), address(good));
    }

    /// The switch is for BSC mainnet only. It opens no other chain.
    function test_switchOpensNoOtherChain() public {
        uint64[4] memory chains = [uint64(1), 137, 11155111, 80002];
        for (uint256 i; i < 4; ++i) {
            vm.chainId(chains[i]);
            vm.expectRevert(); // Zama's BSC config or our own check, whichever runs first
            new ScrittaClearing(token, true);
        }
    }
}
