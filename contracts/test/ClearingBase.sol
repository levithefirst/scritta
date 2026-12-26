// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {ebool, euint64, externalEuint64} from "encrypted-types/EncryptedTypes.sol";
import {TestFhevm} from "@fhevm/forge/TestFhevm.sol";
import {TypedValue} from "@fhevm/forge/TypedValue.sol";
import {EncryptedInput} from "@fhevm/forge/LibEncryptedInput.sol";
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
        clearing = new ScrittaClearing(token, false);
        (outsider, outsiderKey) = makeAddrAndKey("outsider");
    }

    function _open(uint256 count) internal returns (uint256 id) {
        return _open(count, true);
    }

    function _open(uint256 count, bool revealTotals) internal returns (uint256 id) {
        return _open(count, revealTotals, 0);
    }

    function _open(uint256 count, bool revealTotals, uint96 bond) internal returns (uint256 id) {
        delete party;
        delete partyKey;
        for (uint256 i; i < count; ++i) {
            (address account, uint256 key) = makeAddrAndKey(string.concat("company-", vm.toString(i)));
            party.push(account);
            partyKey.push(key);
        }
        vm.prank(operator);
        id = clearing.openCycle(party, 1 days, 1 days, 1 days, revealTotals, bond);
        for (uint256 i; i < count; ++i) {
            hoax(party[i], bond);
            clearing.join{value: bond}(id);
        }
    }

    function _encryptTwo(uint256 who, uint64 iOwe, uint64 theyOwe)
        internal
        returns (externalEuint64 a, externalEuint64 b, bytes memory proof)
    {
        TypedValue[] memory values = new TypedValue[](2);
        values[0] = tvUint64(iOwe);
        values[1] = tvUint64(theyOwe);
        EncryptedInput memory input = encryptValues(values, address(clearing), party[who]);
        return (input.externalEuint64At(0), input.externalEuint64At(1), input.inputProof());
    }

    function _submit(uint256 id, uint256 by, uint256 other, uint64 iOwe, uint64 theyOwe) internal returns (uint256) {
        (externalEuint64 a, externalEuint64 b, bytes memory proof) = _encryptTwo(by, iOwe, theyOwe);
        vm.prank(party[by]);
        return clearing.submitPair(id, party[other], a, b, proof);
    }

    function _confirm(uint256 id, uint256 entryId, uint256 by, uint64 iOwe, uint64 theyOwe) internal {
        (externalEuint64 a, externalEuint64 b, bytes memory proof) = _encryptTwo(by, iOwe, theyOwe);
        vm.prank(party[by]);
        clearing.confirmPair(id, entryId, a, b, proof);
    }

    function _resolve(uint256 id, uint256 entryId) internal returns (bool matched) {
        bytes memory proof;
        (matched, proof) = decryptPublicWithSignatures(clearing.getEntry(id, entryId).matched);
        uint256[] memory ids = new uint256[](1);
        bool[] memory results = new bool[](1);
        ids[0] = entryId;
        results[0] = matched;
        clearing.resolveMatches(id, ids, results, proof);
    }

    /// x records the pair, y confirms the same two amounts, the match bit is opened.
    function _agree(uint256 id, uint256 x, uint256 y, uint64 xOwes, uint64 yOwes) internal {
        uint256 entryId = _submit(id, x, y, xOwes, yOwes);
        _confirm(id, entryId, y, yOwes, xOwes);
        assertTrue(_resolve(id, entryId), "amounts should match");
    }

    /// A=0, B=1, C=2, D=3. The canonical 8 obligations in 6 pair entries.
    function _scenario(uint256 id) internal {
        _agree(id, 0, 1, 20_000 * USDC, 0);
        _agree(id, 2, 1, 0, 25_000 * USDC); // proposed by the creditor, the order must not matter
        _agree(id, 2, 3, 15_000 * USDC, 0);
        _agree(id, 0, 3, 0, 20_000 * USDC);
        _agree(id, 0, 2, 10_000 * USDC, 5_000 * USDC);
        _agree(id, 3, 1, 10_000 * USDC, 15_000 * USDC);
    }

    function _close(uint256 id) internal {
        for (uint256 i; i < party.length; ++i) {
            if (clearing.isReady(id, party[i])) continue;
            vm.prank(party[i]);
            clearing.signalReady(id);
        }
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

    function _settleScenario(uint256 id) internal {
        _scenario(id);
        _close(id);
        _net(id, 100);
        for (uint256 i; i < 4; ++i) _deposit(id, i, _netPayable(id, i));
        assertTrue(_requestAndFinalize(id));
        clearing.settle(id, 0, 4);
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

    function decryptAs(euint64 handle, uint256 key) external returns (uint64) {
        return decrypt(handle, address(clearing), key);
    }

    function openPublicly(euint64 handle) external returns (uint64) {
        return decryptPublic(handle);
    }

    function _canDecrypt(euint64 handle, uint256 key) internal returns (bool ok) {
        (ok,) = address(this).call(abi.encodeCall(this.decryptAs, (handle, key)));
    }

    function _isPublic(euint64 handle) internal returns (bool ok) {
        (ok,) = address(this).call(abi.encodeCall(this.openPublicly, (handle)));
    }

    function _phase(uint256 id) internal view returns (uint8) {
        return uint8(clearing.getCycle(id).phase);
    }
}
