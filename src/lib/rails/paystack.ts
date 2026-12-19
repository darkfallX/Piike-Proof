import { banks, type Bank } from "../model";
import { demo } from "../store";
import { ensure, HttpError } from "../state-machine";
const g = globalThis as typeof globalThis & {
  piikeBankCache?: { banks: Bank[]; expiresAt: number };
};

export function secret() {
  const key = demo
    ? process.env.DEMO_WEBHOOK_SECRET
    : process.env.PAYSTACK_SECRET_KEY;
  ensure(
    key && key.length >= 24 && (demo || key.startsWith("sk_test_")),
    "Configure test credentials.",
    "RAIL_UNAVAILABLE",
    503,
  );
  return key;
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function paystack(path: string, body?: object): Promise<any> {
  const response = await fetch("https://api.paystack.co" + path, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: "Bearer " + secret(),
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(10000),
    cache: "no-store",
  });
  if (!response.ok && path.startsWith("/bank/resolve"))
    throw new HttpError(
      422,
      "ACCOUNT_NOT_FOUND",
      "Account could not be verified. Check bank and number.",
    );
  let data: { status?: boolean; data?: unknown };
  try {
    data = await response.json();
  } catch {
    throw new HttpError(502, "RAIL_UNAVAILABLE", "Bank service unavailable.");
  }
  ensure(
    response.ok && data.status,
    "Bank service unavailable.",
    "RAIL_UNAVAILABLE",
    502,
  );
  return data.data;
}
export async function listBanks(): Promise<Bank[]> {
  if (demo) return banks;
  const cached = g.piikeBankCache;
  if (cached && cached.expiresAt > Date.now()) return cached.banks;
  const seen = new Map<string, Bank>();
  for (let page = 1; page <= 3; page++) {
    const batch = (await paystack(
      `/bank?country=nigeria&currency=NGN&perPage=100&page=${page}`,
    )) as Bank[];
    if (!Array.isArray(batch) || batch.length === 0) break;
    for (const item of batch) {
      if (item?.code && item?.name)
        seen.set(item.code, { code: item.code, name: item.name });
    }
    if (batch.length < 100) break;
  }
  const result = Array.from(seen.values());
  g.piikeBankCache = { banks: result, expiresAt: Date.now() + 600_000 };
  return result;
}
export async function resolveBank(bankCode: string, accountNumber: string) {
  const bank = (await listBanks()).find((b) => b.code === bankCode);
  ensure(bank, "Choose a bank.");
  if (demo) {
    ensure(
      accountNumber === "0123456789" || accountNumber === "1000000001",
      "Account not found. Use 0123456789 in demo.",
      "ACCOUNT_NOT_FOUND",
      422,
    );
    return {
      accountName:
        accountNumber === "0123456789" ? "ADAOBI OKAFOR" : "TUNDE ADEBAYO",
      bankName: bank.name,
    };
  }
  const result = await paystack(
    "/bank/resolve?account_number=" + accountNumber + "&bank_code=" + bankCode,
  );
  ensure(
    result.account_name && result.account_number === accountNumber,
    "Account not found",
    "ACCOUNT_NOT_FOUND",
    422,
  );
  return { accountName: String(result.account_name), bankName: bank.name };
}
export async function recipient(
  name: string,
  bank_code: string,
  account_number: string,
) {
  const r = await paystack("/transferrecipient", {
    type: "nuban",
    currency: "NGN",
    name,
    account_number,
    bank_code,
  });
  ensure(
    r.recipient_code,
    "Could not create recipient.",
    "RAIL_UNAVAILABLE",
    502,
  );
  return String(r.recipient_code);
}
export async function transfer(
  reference: string,
  recipient: string,
  amount: number,
) {
  const r = await paystack("/transfer", {
    source: "balance",
    amount,
    currency: "NGN",
    reference,
    recipient,
  });
  ensure(
    r.domain === "test" &&
      r.reference === reference &&
      r.transfer_code &&
      r.status !== "otp",
    "Check Paystack transfer settings.",
    "RAIL_UNAVAILABLE",
    502,
  );
  return String(r.transfer_code);
}

export async function fetchTransferSessionId(
  transferCode: string,
): Promise<string | null> {
  if (demo) return null;
  try {
    const r = (await paystack(
      "/transfer/" + encodeURIComponent(transferCode),
    )) as { session?: { id?: string | null }; nipSessionId?: string | null };
    const id = r?.session?.id ?? r?.nipSessionId;
    return typeof id === "string" && /^\d{30}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}
