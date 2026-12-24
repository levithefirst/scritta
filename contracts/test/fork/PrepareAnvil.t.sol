// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {TestFhevm} from "@fhevm/forge/TestFhevm.sol";

/// Installs the cleartext FHEVM stack on a running anvil node, for `node script/live-gate.mjs --local`.
contract PrepareAnvil is TestFhevm {
    function test_prepareAnvil() public {
        vm.skip(!vm.envOr("SCRITTA_PREPARE_ANVIL", false));
        fhevm.createSelectFork(getFhevmChain("anvil"));
    }
}
