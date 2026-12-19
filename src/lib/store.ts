import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import {
  createPrivateKey,
  createPublicKey,
  createHash,
  sign,
  randomInt,
} from "node:crypto";
import { sql, type SQL } from "drizzle-orm";
import { SQLiteSyncDialect } from "drizzle-orm/sqlite-core";
import { EventEmitter } from "node:events";
import {
  canonical,
  explorer,
  type Payload,
  type Receipt,
  type Stage,
  type Entry,
} from "./model";
import { ensure, transitions } from "./state-machine";
export { sql };
export const demo = process.env.DEMO_MODE === "true";
export const mode = demo ? "sandbox" : "testnet";
export const SAMPLE_CODES = ["PK-8492", "PK-000F"] as const;
const schema = `
PRAGMA journal_mode=WAL;
PRAGMA busy_timeout=5000;
PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS quotes(id TEXT PRIMARY KEY, fingerprint TEXT NOT NULL, details TEXT NOT NULL, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS payouts(
 id TEXT PRIMARY KEY, idempotency_key TEXT UNIQUE NOT NULL, fingerprint TEXT NOT NULL,
 proof_code TEXT UNIQUE NOT NULL, status TEXT NOT NULL, quote_id TEXT UNIQUE NOT NULL,
 ngn_amount_kobo INTEGER NOT NULL CHECK(ngn_amount_kobo BETWEEN 100000 AND 500000000),
 crypto_amount_units TEXT NOT NULL, crypto_tx_hash TEXT UNIQUE, recipient_account_hash TEXT NOT NULL,
 recipient_bank_code TEXT NOT NULL, provider_transfer_code TEXT UNIQUE, recipient_code TEXT,
 nip_session_id TEXT UNIQUE, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
 CHECK ((status='SETTLED')=(nip_session_id IS NOT NULL)));
CREATE TABLE IF NOT EXISTS proof_receipts(
 proof_code TEXT PRIMARY KEY REFERENCES payouts(proof_code), version INTEGER NOT NULL,
 canonical_payload TEXT NOT NULL, signature_ed25519 TEXT NOT NULL, signing_key_id TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS receipt_events(
 proof_code TEXT REFERENCES payouts(proof_code), version INTEGER NOT NULL, from_status TEXT,
 to_status TEXT NOT NULL,source TEXT NOT NULL,evidence_ref TEXT,created_at TEXT NOT NULL,
 PRIMARY KEY(proof_code,version));
CREATE TRIGGER IF NOT EXISTS immutable_update BEFORE UPDATE ON receipt_events BEGIN SELECT RAISE(ABORT,'append only'); END;
CREATE TRIGGER IF NOT EXISTS immutable_delete BEFORE DELETE ON receipt_events BEGIN SELECT RAISE(ABORT,'append only'); END;
CREATE TABLE IF NOT EXISTS rail_webhooks(
 provider_event_id TEXT PRIMARY KEY,event_type TEXT,hmac_valid INTEGER NOT NULL,proof_code TEXT,body_hash TEXT NOT NULL,received_at TEXT NOT NULL,result TEXT);
`;
const g = globalThis as typeof globalThis & {
  piikeDB?: DatabaseSync;
  piikeBus?: EventEmitter;
};
export const bus = (g.piikeBus ??= new EventEmitter().setMaxListeners(0));
export function db() {
  if (!g.piikeDB) {
    const path = process.env.DATABASE_URL || "data/piike.sqlite";
    mkdirSync(dirname(path), { recursive: true });
    const conn = new DatabaseSync(path);
    conn.exec(schema);
    g.piikeDB = conn;
  }
  return g.piikeDB;
}
const dialect = new SQLiteSyncDialect();
function query(q: SQL) {
  const { sql: statement, params } = dialect.sqlToQuery(q);
  const stmt = db().prepare(statement),
    args = params as SQLInputValue[];
  return {
    run: () => stmt.run(...args),
    get: () => stmt.get(...args),
    all: () => stmt.all(...args),
  };
}
export const run = (q: SQL) => query(q).run();
export const one = (q: SQL) => query(q).get();
export function atomic<T>(fn: () => T): T {
  const conn = db();
  conn.exec("BEGIN IMMEDIATE");
  try {
    const result = fn();
    conn.exec("COMMIT");
    return result;
  } catch (e) {
    conn.exec("ROLLBACK");
    throw e;
  }
}
export const hash = (s: string) => createHash("sha256").update(s).digest("hex");
export const now = () => new Date().toISOString();
export function keyPair() {
  const seed = process.env.PIIKE_ED25519_PRIVATE_KEY_HEX || "";
  if (!/^[a-f0-9]{64}$/i.test(seed)) throw Error("Run npm run setup");
  const secret = createPrivateKey({
    key: Buffer.from("302e020100300506032b657004220420" + seed, "hex"),
    format: "der",
    type: "pkcs8",
  });
  const publicKeyJwk = createPublicKey(secret).export({ format: "jwk" });
  const publicKeyHex = Buffer.from(publicKeyJwk.x!, "base64url").toString(
    "hex",
  );
  if (publicKeyHex !== process.env.PIIKE_ED25519_PUBLIC_KEY_HEX)
    throw Error("Signing key mismatch");
  return {
    secret,
    info: {
      kid: "piike-" + hash(publicKeyHex).slice(0, 12),
      alg: "Ed25519",
      publicKeyHex,
      publicKeyJwk,
      active: true,
    },
  };
}
export function code() {
  const alphabet = "23456789ABCDEFGHJKMNPQRSTVWXYZ";
  let result = "";
  do {
    result =
      "PK-" +
      Array.from(
        { length: 4 },
        () => alphabet[randomInt(alphabet.length)],
      ).join("");
  } while (
    one(sql`select 1 from payouts where proof_code=${result}`) ||
    ["PK-ZZZZ", ...SAMPLE_CODES].includes(result)
  );
  return result;
}
export function read(c: string): Receipt {
  const row = one(sql`SELECT * FROM proof_receipts WHERE proof_code=${c}`);
  ensure(row, "Receipt not found", "RECEIPT_NOT_FOUND", 404);
  const canonicalPayload = String(row.canonical_payload),
    payload = JSON.parse(canonicalPayload) as Payload;
  ensure(payload.mode === mode, "Receipt not found", "RECEIPT_NOT_FOUND", 404);
  const events = query(
    sql`SELECT version,to_status AS toStatus,source,evidence_ref AS evidenceRef,created_at AS createdAt FROM receipt_events WHERE proof_code=${c} AND version<=${payload.version} ORDER BY version`,
  ).all() as Entry[];
  return {
    payload,
    canonicalPayload,
    signatureEd25519: String(row.signature_ed25519),
    signingKeyId: String(row.signing_key_id),
    explorerUrl: explorer(payload),
    releaseGoodsAllowed: payload.status === "SETTLED",
    events,
  };
}
// Mutations run inside the caller's SQLite transaction. Notify only after commit.
export function record(
  p: Payload,
  from: Stage | null,
  source: string,
  ref: string | null,
) {
  const c = p.proofCode,
    raw = canonical(p),
    { secret, info } = keyPair();
  const sig = sign(null, Buffer.from(raw), secret).toString("base64url");
  run(sql`INSERT INTO proof_receipts VALUES(${c},${p.version},${raw},${sig},${info.kid})
 ON CONFLICT(proof_code) DO UPDATE SET version=excluded.version,canonical_payload=excluded.canonical_payload,signature_ed25519=excluded.signature_ed25519,signing_key_id=excluded.signing_key_id`);
  run(
    sql`INSERT INTO receipt_events VALUES(${c},${p.version},${from},${p.status},${source},${ref},${p.signedAt})`,
  );
}
export function advance(
  c: string,
  to: Stage,
  source: string,
  ref: string | null = null,
  nip: string | null = null,
) {
  const p = read(c).payload;
  ensure(
    transitions[p.status].includes(to),
    "Invalid transition",
    "INVALID_STATE",
    409,
  );
  if (to === "SETTLED" || to === "REVERSED") ensure(source === "RAIL_WEBHOOK");
  ensure(to === "SETTLED" ? /^\d{30}$/.test(nip || "") : nip === null);
  const at = now();
  run(
    sql`UPDATE payouts SET status=${to}, nip_session_id=${nip},updated_at=${at} WHERE proof_code=${c}`,
  );
  record(
    {
      ...p,
      status: to,
      version: p.version + 1,
      signedAt: at,
      nipSessionId: nip,
    },
    p.status,
    source,
    ref,
  );
}
export function transition(
  c: string,
  to: Stage,
  source: string,
  ref: string | null = null,
) {
  atomic(() => advance(c, to, source, ref));
  bus.emit(c);
}
