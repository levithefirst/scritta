// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {MockConfidentialToken} from "./MockConfidentialToken.sol";

interface IERC20Pull {
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
}

/// @dev Stands in for a confidential wrapper with 6 decimals around an 18-decimal token, because no
/// official cUSDT or cUSDC exists on BSC mainnet yet. Test code only.
contract MockWrapper is MockConfidentialToken {
    address public immutable underlying;
    uint256 public immutable rate;
    uint8 public immutable decimals;

    constructor(address underlying_, uint256 rate_, uint8 decimals_) {
        (underlying, rate, decimals) = (underlying_, rate_, decimals_);
    }

    function wrap(address to, uint64 amount) external {
        require(IERC20Pull(underlying).transferFrom(msg.sender, address(this), amount * rate), "no tokens");
        _credit(to, FHE.asEuint64(amount));
    }
}
