// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FhevmHCUMeter} from "@fhevm/forge/IFhevm.sol";
import {console2} from "forge-std/console2.sol";
import {ClearingBase} from "./ClearingBase.sol";
import {ScrittaClearing} from "../src/ScrittaClearing.sol";

/// Measures each step against the live caps: 20,000,000 HCU per transaction, 5,000,000 depth.
/// Isolate mode makes every call its own transaction, as on a real chain, so the caps are enforced
/// on each step and depth does not carry over from one step to the next.
/// forge-config: default.isolate = true
contract LimitsTest is ClearingBase {
    uint256 internal constant TX_CAP = 20_000_000;
    uint256 internal constant DEPTH_CAP = 5_000_000;
    /// Batch sizes the operator can always use, whatever the size of the cycle.
    uint256 internal constant NETTING_BATCH = 20;
    uint256 internal constant SETTLE_BATCH = 5;

    function _measure(string memory label, uint256 gasBefore) internal returns (FhevmHCUMeter memory hcu) {
        uint256 gasUsed = gasBefore - gasleft();
        hcu = lastHCU();
        console2.log(label);
        console2.log("  gas, HCU, depth:", gasUsed, hcu.transaction, hcu.maxHandle);
        assertLt(hcu.transaction, TX_CAP, label);
        assertLt(hcu.maxHandle, DEPTH_CAP, label);
    }

    /// A ring plus a hub: every party owes its neighbour and party 0, so party 0 has the longest sum.
    function _cycleOf(uint256 n) internal {
        uint256 id = _open(n);
        for (uint256 i; i < n; ++i) {
            _agree(id, i, (i + 1) % n, uint64(1000 + i));
            if (i > 0 && i + 1 < n) _agree(id, i, 0, uint64(10 + i));
        }
        _close(id);
        while (clearing.getCycle(id).phase == ScrittaClearing.Phase.Netting) {
            resetHCU();
            uint256 g = gasleft();
            clearing.computeNetting(id, NETTING_BATCH);
            _measure("computeNetting batch", g);
        }
        for (uint256 i; i < n; ++i) _deposit(id, i, _netPayable(id, i));
        resetHCU();
        uint256 gasBefore = gasleft();
        vm.prank(operator);
        clearing.requestSettlement(id);
        _measure("requestSettlement", gasBefore);
        (bool funded, bytes memory proof) = decryptPublicWithSignatures(clearing.getCycle(id).funded);
        clearing.finalizeFunding(id, funded, proof);
        for (uint256 i; i < n; i += SETTLE_BATCH) {
            resetHCU();
            gasBefore = gasleft();
            clearing.settle(id, i, i + SETTLE_BATCH);
            _measure("settle batch", gasBefore);
        }
        assertEq(uint8(clearing.getCycle(id).phase), uint8(ScrittaClearing.Phase.Settled));
    }

    function test_limits_4() public {
        _cycleOf(4);
    }

    function test_limits_10() public {
        _cycleOf(10);
    }

    function test_limits_20() public {
        _cycleOf(20);
    }
}
