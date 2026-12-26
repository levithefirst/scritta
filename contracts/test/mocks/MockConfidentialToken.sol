// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, ebool, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaBscConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {IERC7984Minimal} from "../../src/interfaces/IERC7984Minimal.sol";

/// @dev Small ERC-7984 style token for local tests. Same transfer rule as the real token:
/// a transfer the holder cannot cover moves an encrypted zero instead of reverting.
contract MockConfidentialToken is ZamaBscConfig, IERC7984Minimal {
    mapping(address => euint64) private _balances;
    mapping(address => mapping(address => uint48)) private _operators;

    error UnauthorizedSpender();
    error UnauthorizedAmount();

    function mint(address to, uint64 amount) external {
        _credit(to, FHE.asEuint64(amount));
    }

    function confidentialBalanceOf(address account) external view returns (euint64) {
        return _balances[account];
    }

    function isOperator(address holder, address spender) public view returns (bool) {
        return holder == spender || block.timestamp <= _operators[holder][spender];
    }

    function setOperator(address operator, uint48 until) external {
        _operators[msg.sender][operator] = until;
    }

    function confidentialTransfer(address to, euint64 amount) external returns (euint64) {
        return _move(msg.sender, to, amount);
    }

    function confidentialTransferFrom(address from, address to, euint64 amount) external returns (euint64) {
        if (!isOperator(from, msg.sender)) revert UnauthorizedSpender();
        return _move(from, to, amount);
    }

    function _move(address from, address to, euint64 amount) private returns (euint64 moved) {
        if (!FHE.isAllowed(amount, msg.sender)) revert UnauthorizedAmount();
        ebool covered = FHE.le(amount, _balances[from]);
        moved = FHE.select(covered, amount, FHE.asEuint64(0));
        euint64 left = FHE.sub(_balances[from], moved);
        FHE.allowThis(left);
        FHE.allow(left, from);
        _balances[from] = left;
        _credit(to, moved);
        FHE.allow(moved, from);
        FHE.allow(moved, to);
        FHE.allowThis(moved);
    }

    function _credit(address to, euint64 amount) internal {
        euint64 balance = FHE.add(_balances[to], amount);
        FHE.allowThis(balance);
        FHE.allow(balance, to);
        _balances[to] = balance;
    }
}
