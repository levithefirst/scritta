// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {ebool, euint64, externalEuint64} from "encrypted-types/EncryptedTypes.sol";
import {TestFhevm} from "@fhevm/forge/TestFhevm.sol";
import {ScrittaClearing} from "../src/ScrittaClearing.sol";
import {ScrittaNetting} from "../src/ScrittaNetting.sol";
import {IERC7984Minimal} from "../src/interfaces/IERC7984Minimal.sol";
import {MockConfidentialToken} from "./mocks/MockConfidentialToken.sol";

abstract contract ClearingBase is TestFhevm {
    uint64 internal constant USDC = 1e6;

    ScrittaClearing internal clearing;
    IERC7984Minimal internal token;
    address internal operator = makeAddr("operator");
    address internal outsider;
    uint256 internal outsiderKey;
    address[] internal party;
    uint256[] internal partyKey;

    function setUp() public virtual override {
        super.setUp();
        token = new MockConfidentialToken();
        clearing = new ScrittaClearing(token);
        (outsider, outsiderKey) = makeAddrAndKey("outsider");
    }

    function _open(uint256 count) internal returns (uint256 id) {
        delete party;
        delete partyKey;
        for (uint256 i; i < count; ++i) {
            (address account, uint256 key) = makeAddrAndKey(string.concat("company-", vm.toString(i)));
            party.push(account);
            partyKey.push(key);
        }
        vm.prank(operator);
        id = clearing.openCycle(party, 1 days, 1 days, 1 days);
        for (uint256 i; i < count; ++i) {
            vm.prank(party[i]);
            clearing.join(id);
        }
    }

    function _submit(uint256 id, uint256 by, uint256 debtor, uint256 creditor, uint64 amount)
        internal
        returns (uint256)
    {
        (externalEuint64 v, bytes memory proof) = encryptUint64(amount, address(clearing), party[by]);
        vm.prank(party[by]);
        return clearing.submitObligation(id, party[debtor], party[creditor], v, proof);
    }

    function _confirm(uint256 id, uint256 obligationId, uint256 by, uint64 amount) internal {
        (externalEuint64 v, bytes memory proof) = encryptUint64(amount, address(clearing), party[by]);
        vm.prank(party[by]);
        clearing.confirmObligation(id, obligationId, v, proof);
    }

    function _resolve(uint256 id, uint256 obligationId) internal returns (bool matched) {
        bytes memory proof;
        (matched, proof) = decryptPublicWithSignatures(clearing.getObligation(id, obligationId).matched);
        uint256[] memory ids = new uint256[](1);
        bool[] memory results = new bool[](1);
        ids[0] = obligationId;
        results[0] = matched;
        clearing.resolveMatches(id, ids, results, proof);
    }

    /// Debtor proposes, creditor confirms with the same amount, match bit opened.
    function _agree(uint256 id, uint256 debtor, uint256 creditor, uint64 amount) internal {
        uint256 obligationId = _submit(id, debtor, debtor, creditor, amount);
        _confirm(id, obligationId, creditor, amount);
        assertTrue(_resolve(id, obligationId), "amounts should match");
    }

    /// A=0, B=1, C=2, D=3. The canonical 8 obligations.
    function _scenario(uint256 id) internal {
        _agree(id, 0, 1, 20_000 * USDC);
        _agree(id, 1, 2, 25_000 * USDC);
        _agree(id, 2, 3, 15_000 * USDC);
        _agree(id, 3, 0, 20_000 * USDC);
        _agree(id, 0, 2, 10_000 * USDC);
        _agree(id, 2, 0, 5_000 * USDC);
        _agree(id, 1, 3, 15_000 * USDC);
        _agree(id, 3, 1, 10_000 * USDC);
    }

    function _close(uint256 id) internal {
        vm.prank(operator);
        clearing.closeSubmissions(id);
    }

    function _net(uint256 id, uint256 batch) internal {
        while (clearing.getCycle(id).phase == ScrittaClearing.Phase.Netting) clearing.computeNetting(id, batch);
    }

    function _deposit(uint256 id, uint256 who, uint64 amount) internal {
        MockConfidentialToken(address(token)).mint(party[who], amount);
        vm.prank(party[who]);
        token.setOperator(address(clearing), uint48(block.timestamp + 1 hours));
        (externalEuint64 v, bytes memory proof) = encryptUint64(amount, address(clearing), party[who]);
        vm.prank(party[who]);
        clearing.deposit(id, v, proof);
    }

    function _requestAndFinalize(uint256 id) internal returns (bool funded) {
        vm.prank(operator);
        clearing.requestSettlement(id);
        bytes memory proof;
        (funded, proof) = decryptPublicWithSignatures(clearing.getCycle(id).funded);
        clearing.finalizeFunding(id, funded, proof);
    }

    function _netPayable(uint256 id, uint256 who) internal returns (uint64) {
        return decrypt(clearing.getPosition(id, party[who]).netPayable, address(clearing), partyKey[who]);
    }

    function _netReceivable(uint256 id, uint256 who) internal returns (uint64) {
        return decrypt(clearing.getPosition(id, party[who]).netReceivable, address(clearing), partyKey[who]);
    }

    function _balance(uint256 who) internal returns (uint64) {
        euint64 handle = token.confidentialBalanceOf(party[who]);
        return euint64.unwrap(handle) == 0 ? 0 : plaintextOf(handle);
    }

    function _phase(uint256 id) internal view returns (uint8) {
        return uint8(clearing.getCycle(id).phase);
    }
}
