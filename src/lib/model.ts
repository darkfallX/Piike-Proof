export const stages = [
  "INITIATED",
  "CRYPTO_CONFIRMED",
  "NAIRA_PROCESSING",
  "SETTLED",
  "FAILED",
  "REVERSED",
] as const;
export type Stage = (typeof stages)[number];
export type Outcome =
  "transfer.success" | "transfer.reversed" | "transfer.failed";
export type Bank = { name: string; code: string };
export type Quote = {
  quoteId: string;
  accountName: string;
  bankName: string;
  fxRateKoboPerUsd: number;
  feeKobo: number;
  cryptoAmountUnits: string;
  quoteExpiresAt: string;
};
export type Payload = {
  proofCode: string;
  version: number;
  status: Stage;
  ngnAmountKobo: number;
  cryptoAsset: "USDC";
  cryptoAmountUnits: string;
  cryptoNetwork: "base-sepolia";
  cryptoTxHash: string | null;
  recipientMaskedName: string;
  recipientBankName: string;
  recipientLast4: string;
  nipSessionId: string | null;
  signedAt: string;
  mode: "sandbox" | "testnet";
};
export type Entry = {
  toStatus: Stage;
  source: string;
  evidenceRef: string | null;
  createdAt: string;
  version: number;
};
export type Receipt = {
  payload: Payload;
  canonicalPayload: string;
  signatureEd25519: string;
  signingKeyId: string;
  explorerUrl: string | null;
  releaseGoodsAllowed: boolean;
  events: Entry[];
};
export type Key = {
  kid: string;
  publicKeyHex: string;
  publicKeyJwk: JsonWebKey;
  active: boolean;
};
export function canonical(p: Payload) {
  return JSON.stringify(p, Object.keys(p).sort());
}
export const amount = (kobo: number, full = false) =>
  "₦" +
  (kobo / 100).toLocaleString("en-US", {
    minimumFractionDigits: full || kobo % 100 ? 2 : 0,
    maximumFractionDigits: 2,
  });
export const tokens = (units: string) =>
  (Number(units) / 1e6).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 6,
  });
export function cost(kobo: number, fee: number, rate: number) {
  return (
    (BigInt(kobo + fee) * 1000000n + BigInt(rate) - 1n) /
    BigInt(rate)
  ).toString();
}
export function time(s: string, date = false) {
  return (
    new Date(s).toLocaleString("en-GB", {
      timeZone: "Africa/Lagos",
      ...(date ? { day: "numeric", month: "short", year: "numeric" } : {}),
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }) + (date ? " WAT" : "")
  );
}
export function explorer(p: Payload) {
  return /^0x[a-f0-9]{64}$/i.test(p.cryptoTxHash || "")
    ? "https://sepolia.basescan.org/tx/" + p.cryptoTxHash
    : null;
}
export const banks: Bank[] = [
  ["058", "GTBank"],
  ["044", "Access Bank"],
  ["011", "First Bank"],
  ["50211", "Kuda Bank"],
  ["50515", "Moniepoint"],
  ["999992", "OPay"],
  ["033", "UBA"],
  ["057", "Zenith Bank"],
].map(([code, name]) => ({ code, name }));
export const statusText: Record<Stage, string> = {
  INITIATED: "Payment started",
  CRYPTO_CONFIRMED: "Crypto confirmed",
  NAIRA_PROCESSING: "Naira in transit",
  SETTLED: "Settled in Naira",
  FAILED: "Transfer failed",
  REVERSED: "Transfer reversed",
};
export const codePattern = /^PK-[A-Z0-9]{4}$/;
