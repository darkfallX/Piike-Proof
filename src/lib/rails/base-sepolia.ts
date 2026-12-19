import {
  createPublicClient,
  createWalletClient,
  http,
  fallback,
  erc20Abi,
  parseEventLogs,
  isAddress,
  encodeFunctionData,
  keccak256,
  type Hex,
} from "viem";
import { baseSepolia } from "viem/chains";
import { privateKeyToAccount } from "viem/accounts";
import { ensure } from "../state-machine";
const DEFAULT_USDC = "0x036CbD53842c5426634e7929541eC2318f3dCF7e";

function tokenAddress() {
  const token = process.env.BASE_SEPOLIA_USDC_ADDRESS || DEFAULT_USDC;
  ensure(isAddress(token), "Invalid token address.", "RAIL_UNAVAILABLE", 503);
  return token;
}

function publicTransport() {
  return fallback(
    [
      http(process.env.BASE_SEPOLIA_RPC_URL || undefined),
      http(process.env.BASE_SEPOLIA_FALLBACK_URL || undefined),
    ],
    { retryCount: 1 },
  );
}

export function hasRelayer() {
  const key = process.env.DEMO_RELAYER_PRIVATE_KEY || "";
  const receiver = process.env.BASE_SEPOLIA_RECEIVER || "";
  return /^0x[a-fA-F0-9]{64}$/.test(key) && isAddress(receiver);
}

function rail() {
  const key = process.env.DEMO_RELAYER_PRIVATE_KEY,
    receiver = process.env.BASE_SEPOLIA_RECEIVER || "";
  const token = tokenAddress();
  ensure(
    key &&
      /^0x[a-fA-F0-9]{64}$/.test(key) &&
      isAddress(receiver) &&
      isAddress(token),
    "Configure a test relayer and receiver.",
    "RAIL_UNAVAILABLE",
    503,
  );
  const account = privateKeyToAccount(key as Hex);
  ensure(account.address.toLowerCase() !== receiver.toLowerCase());
  const transport = publicTransport();
  return {
    token,
    receiver,
    account,
    client: createPublicClient({ chain: baseSepolia, transport }),
    wallet: createWalletClient({ account, chain: baseSepolia, transport }),
  };
}
export async function prepare(units: string) {
  const { wallet, token, receiver, client } = rail();
  ensure(
    (await client.getChainId()) === baseSepolia.id,
    "Wrong chain.",
    "RAIL_UNAVAILABLE",
    503,
  );
  const request = await wallet.prepareTransactionRequest({
    to: token,
    data: encodeFunctionData({
      abi: erc20Abi,
      functionName: "transfer",
      args: [receiver, BigInt(units)],
    }),
  });
  const serializedTransaction = await wallet.signTransaction(request);
  return {
    hash: keccak256(serializedTransaction),
    send: () => wallet.sendRawTransaction({ serializedTransaction }),
  };
}
export async function verifyPublicTx(hash: Hex) {
  const token = tokenAddress();
  const client = createPublicClient({
    chain: baseSepolia,
    transport: publicTransport(),
  });
  const receipt = await client.getTransactionReceipt({ hash });
  if (receipt.status !== "success") return false;
  const receiver = process.env.BASE_SEPOLIA_RECEIVER || "";
  return parseEventLogs({
    abi: erc20Abi,
    eventName: "Transfer",
    logs: receipt.logs,
  }).some(
    (l) =>
      l.address.toLowerCase() === token.toLowerCase() &&
      l.args.value > 0n &&
      (!isAddress(receiver) ||
        l.args.to.toLowerCase() === receiver.toLowerCase()),
  );
}

export async function confirmed(hash: Hex, units: string) {
  const { client, token, receiver, account } = rail();
  const receipt = await client.getTransactionReceipt({ hash });
  return (
    receipt.status === "success" &&
    parseEventLogs({
      abi: erc20Abi,
      eventName: "Transfer",
      logs: receipt.logs,
    }).some(
      (l) =>
        l.address.toLowerCase() === token.toLowerCase() &&
        l.args.from.toLowerCase() === account.address.toLowerCase() &&
        l.args.to.toLowerCase() === receiver.toLowerCase() &&
        l.args.value === BigInt(units),
    )
  );
}
