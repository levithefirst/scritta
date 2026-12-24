// Shared chain, SDK and key helpers. BSC Testnet (97), or a local anvil node with --local.
import { existsSync, readFileSync } from "node:fs";
import { createPublicClient, createWalletClient, http, parseAbi } from "viem";
import { anvil, bscTestnet } from "viem/chains";
import { cleartext, memoryStorage, ZamaSDK } from "@zama-fhe/sdk";
import { anvil as fheAnvil, bscTestnet as fheBscTestnet } from "@zama-fhe/sdk/chains";
import { node } from "@zama-fhe/sdk/node";
import { createConfig } from "@zama-fhe/sdk/viem";

export const LOCAL = process.argv.includes("--local");
export const RPC_URL = LOCAL
  ? "http://127.0.0.1:8545"
  : (process.env.BSC_TESTNET_RPC_URL ?? "https://bsc-testnet-rpc.publicnode.com");
const chain = LOCAL ? anvil : bscTestnet;
// The stack that @fhevm/forge installs on anvil signs under its own gateway domain.
const localGateway = {
  gatewayChainId: 100733346448153,
  verifyingContractAddressInputVerification: "0x6189F6c0c3E40B4a3c72ec86262295D78d845297",
  verifyingContractAddressDecryption: "0xEaaA2FC6BC259dF015Aa7Dc8e59e0B67df622721",
};
const fheChain = LOCAL
  ? { ...fheAnvil, ...localGateway, network: RPC_URL }
  : { ...fheBscTestnet, network: RPC_URL };
export const EXPLORER = "https://testnet.bscscan.com";
export const ADDRESSES = {
  cUSDCMock: "0xbD875FBC6048461f703691793049Da082CeF9e78",
  usdcMock: "0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC",
  wrappersRegistry: "0x84c5B9669b1BA109D31096c64AFEF1473Ac4Db43",
  acl: "0x9Adac873Ae2f737AF011f0778305Cff0B220ac36",
  executor: "0x24f6bBCd97E2FE90E43cb9C32B89A9828d8Ece08",
  hcuLimit: "0x7bDfa66E82659de3e47C6bc69E97B82f7142441E",
  inputVerifier: "0xDd378841F0125656b97818d9d371e1027Df4c424",
  kmsVerifier: "0x1F7CAD0c05fDED5F988683AdfDB4F242b310cdcB",
  protocolConfig: "0xC320dd3d4e15D8E4c20dff42fE09Aa936A88b3ED",
  handleAllower: "0x623BaB595de4493e0d3C9E5b18a16dD6C74A95aF",
};

export const tokenAbi = parseAbi([
  "function mint(address to, uint256 amount)",
  "function approve(address spender, uint256 amount) returns (bool)",
  "function wrap(address to, uint256 amount) returns (bytes32)",
  "function setOperator(address operator, uint48 until)",
  "function confidentialBalanceOf(address account) view returns (bytes32)",
  "function confidentialTransfer(address to, bytes32 amount, bytes proof) returns (bytes32)",
]);

export const publicClient = createPublicClient({
  chain,
  pollingInterval: LOCAL ? 50 : 750,
  transport: http(RPC_URL, { retryCount: 4, timeout: 20_000 }),
});

export async function assertTestnet() {
  const id = await publicClient.getChainId();
  if (id !== chain.id) throw new Error(`refusing to run on chain ${id}, expected ${chain.id}`);
}

export function walletFor(account) {
  return createWalletClient({ account, chain, transport: http(RPC_URL, { timeout: 20_000 }) });
}

// One SDK instance per account, because decryption permits are signed by that account.
export function sdkFor(account) {
  return new ZamaSDK(
    createConfig({
      chains: [fheChain],
      publicClient,
      walletClient: walletFor(account),
      storage: memoryStorage,
      permitStorage: memoryStorage,
      relayers: { [fheChain.id]: LOCAL ? cleartext() : node() },
      telemetry: "off",
    }),
  );
}

export async function timed(work) {
  const start = performance.now();
  const value = await work();
  return { value, seconds: Number(((performance.now() - start) / 1000).toFixed(2)) };
}

// Reads KEY=value lines without printing them.
export function loadEnvFile(path) {
  if (!existsSync(path)) return {};
  return Object.fromEntries(
    readFileSync(path, "utf8")
      .split("\n")
      .map((line) => line.replace(/^export\s+/, "").match(/^([A-Z0-9_]+)\s*=\s*["']?([^"'\s]+)/i))
      .filter(Boolean)
      .map((match) => [match[1], match[2]]),
  );
}
