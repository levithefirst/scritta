// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

/// @notice What the mainnet switch reads from a confidential wrapper token before it accepts it.
interface IERC7984WrapperMinimal {
    function decimals() external view returns (uint8);

    /// @return units of the underlying token that one unit of the confidential token stands for
    function rate() external view returns (uint256);

    function underlying() external view returns (address);
}

interface IERC20Decimals {
    function decimals() external view returns (uint8);
}
