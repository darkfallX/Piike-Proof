"use client";
import { useState } from "react";
import Link from "next/link";
import { QRCodeSVG } from "qrcode.react";
import {
  CircleCheck,
  Clock3,
  OctagonX,
  ShieldCheck,
  TriangleAlert,
  Share2,
  ChevronDown,
  Check,
  ExternalLink,
} from "lucide-react";
import {
  amount,
  explorer,
  statusText,
  time,
  tokens,
  type Receipt,
  type Key,
  type Outcome,
} from "@/lib/model";
import { verifyBytes } from "@/lib/verify";
import { api, CopyButton, Shell, Tear, useDemo } from "./shared";
import { useReceipt } from "./useReceipt";
function Inspector({ r, k }: { r: Receipt; k: Key }) {
  const [value, set] = useState(r.canonicalPayload),
    [valid, check] = useState(true);
  return (
    <details className="inspect">
      <summary>
        <ShieldCheck />
        <span>
          Ed25519 signature verified in browser
          <small>Inspect proof · v{r.payload.version}</small>
        </span>
        <ChevronDown />
      </summary>
      <div className="raw">
        <a href="/.well-known/piike-proof.json" target="_blank">
          Public key · {k.kid}
        </a>
        <p>{k.publicKeyHex}</p>
        <strong>Signature</strong>
        <p>{r.signatureEd25519}</p>
        <label htmlFor="tamper">Tamper test · Edit signed JSON</label>
        <textarea
          id="tamper"
          spellCheck={false}
          value={value}
          onChange={async (e) => {
            const next = e.target.value;
            set(next);
            check(await verifyBytes(next, r, k));
          }}
        />
        <div role="status" className={valid ? "" : "invalid"}>
          {valid ? "Signature valid" : "Signature invalid. Receipt tampered."}
        </div>
        <div className="actions">
          <button
            type="button"
            onClick={() => {
              set(r.canonicalPayload);
              check(true);
            }}
          >
            Reset
          </button>
          <CopyButton text={JSON.stringify(r)} label="Copy signed receipt" />
        </div>
      </div>
    </details>
  );
}
const SAMPLE_CODES = new Set(["PK-8492", "PK-000F"]);
function Controls({ r }: { r: Receipt }) {
  const [error, set] = useState(""),
    [busy, wait] = useState(false);
  if (SAMPLE_CODES.has(r.payload.proofCode)) return null;
  async function trigger(outcome: Outcome) {
    wait(true);
    set("");
    try {
      await api("demo/dispatch-webhook", {
        proofCode: r.payload.proofCode,
        outcome,
      });
    } catch (e) {
      set((e as Error).message);
    } finally {
      wait(false);
    }
  }
  const settled = r.payload.status === "SETTLED";
  const pending = ["INITIATED", "CRYPTO_CONFIRMED"].includes(r.payload.status);
  if (!settled && !pending && r.payload.status !== "NAIRA_PROCESSING")
    return null;
  return (
    <div className="controls">
      <span>Sandbox webhook</span>
      {pending ? (
        <small>Preparing Naira rail…</small>
      ) : settled ? (
        <button disabled={busy} onClick={() => trigger("transfer.reversed")}>
          Reverse
        </button>
      ) : (
        <>
          <button disabled={busy} onClick={() => trigger("transfer.success")}>
            Settle
          </button>
          <button disabled={busy} onClick={() => trigger("transfer.failed")}>
            Fail
          </button>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
function Timeline({ r }: { r: Receipt }) {
  const failed = ["FAILED", "REVERSED"].includes(r.payload.status);
  return (
    <ol className="timeline">
      {[
        "CRYPTO_CONFIRMED",
        "NAIRA_PROCESSING",
        failed ? r.payload.status : "SETTLED",
      ].map((s, i) => {
        const e = r.events.find((e) => e.toStatus === s);
        return (
          <li key={s} className={e ? "done" : ""}>
            <i>{e && (failed && i === 2 ? <OctagonX /> : <Check />)}</i>
            <span>
              {
                [
                  "Crypto confirmed",
                  "Payout sent",
                  failed ? statusText[r.payload.status] : "Naira settled",
                ][i]
              }
            </span>
            <small>{e ? time(e.createdAt) : "Pending"}</small>
          </li>
        );
      })}
    </ol>
  );
}
function Share({ url }: { url: string }) {
  const [manual, set] = useState(false);
  return (
    <>
      <div className="actions">
        <CopyButton text={url} label="Copy link" />
        <button
          className="outline"
          onClick={async () => {
            try {
              if (navigator.share)
                await navigator.share({ title: "Piike Proof", url });
              else set(!manual);
            } catch {
              set(true);
            }
          }}
        >
          <Share2 />
          Share
        </button>
      </div>
      {manual && (
        <input
          className="well"
          aria-label="Share receipt link"
          readOnly
          value={url}
          onFocus={(e) => e.target.select()}
        />
      )}
    </>
  );
}
export default function Ticket({
  code,
  buyer,
}: {
  code: string;
  buyer: boolean;
}) {
  const demo = useDemo(),
    { current, live, error } = useReceipt(code);
  if (!current || error)
    return (
      <Shell light={!buyer}>
        <div className="content paper pad empty">
          {error ? (
            <>
              <TriangleAlert />
              <h2>{error}</h2>
              <p role="alert">Do not release goods.</p>
              <Link className="primary" href="/verify">
                Check another code
              </Link>
            </>
          ) : (
            <>
              <div className="skeleton" />
              Verifying receipt…
            </>
          )}
        </div>
      </Shell>
    );
  const { r, k } = current,
    p = r.payload,
    s = p.status,
    url = location.origin + "/r/" + p.proofCode,
    link = explorer(p);
  const ok = s === "SETTLED" && live;
  const Icon = ok
    ? CircleCheck
    : ["REVERSED", "FAILED"].includes(s)
      ? OctagonX
      : Clock3;
  return (
    <Shell live={live} light={!buyer}>
      <div className={"content ticket " + (buyer ? "buyer" : "merchant")}>
        <div className="paper">
          <div
            className={"verdict " + (live ? s : "INITIATED")}
            key={s + String(live)}
            role="status"
          >
            <Icon />
            <div>
              <small>{demo ? "Sandbox" : "Testnet"} · No real money</small>
              <h2>{live ? statusText[s] : "Status unavailable"}</h2>
              {!buyer && (
                <strong>
                  {ok
                    ? "Demo only. Match bank alert."
                    : "Do not release goods."}
                </strong>
              )}
              {!live && <small>Last verified {time(p.signedAt, true)}</small>}
            </div>
          </div>
          {buyer ? (
            <div className="qr">
              <a href={"/r/" + code} aria-label="View merchant receipt">
                <QRCodeSVG value={url} size={220} level="M" marginSize={4} />
              </a>
              <h1>{code}</h1>
              <Share url={url} />
            </div>
          ) : (
            <div className="total">
              <h1>{amount(p.ngnAmountKobo, true)}</h1>
              <small>{time(p.signedAt, true)}</small>
            </div>
          )}
          <Tear />
          <div className="ledger">
            {buyer ? (
              <div>
                <span>Amount</span>
                <b className="mono">{amount(p.ngnAmountKobo, true)}</b>
              </div>
            ) : (
              <div>
                <span>Recipient</span>
                <b>{p.recipientMaskedName}</b>
              </div>
            )}
            <div>
              <span>Bank</span>
              <b>
                {p.recipientBankName} · ••••{p.recipientLast4}
              </b>
            </div>
            {!buyer && (
              <div>
                <span>Proof code</span>
                <b className="mono">{code}</b>
              </div>
            )}
            <div>
              <span>Crypto leg</span>
              <b>
                <span className="mono">{tokens(p.cryptoAmountUnits)} USDC</span>
                <small>Base Sepolia{demo && !link ? " · Simulated" : ""}</small>
                {link && (
                  <a target="_blank" rel="noopener noreferrer" href={link}>
                    Basescan {p.cryptoTxHash?.slice(0, 6)}…
                    {p.cryptoTxHash?.slice(-4)}
                    <ExternalLink />
                  </a>
                )}
              </b>
            </div>
            {(!buyer || ok || ["REVERSED", "FAILED"].includes(s)) && (
              <div className={ok ? "session" : ""}>
                <span>NIP session ID</span>
                {ok ? (
                  <b className="mono">
                    {p.nipSessionId}
                    <CopyButton text={p.nipSessionId!} />
                  </b>
                ) : (
                  <b>
                    {["REVERSED", "FAILED"].includes(s)
                      ? "None"
                      : s === "SETTLED"
                        ? "Hidden while offline"
                        : "Awaiting settlement"}
                  </b>
                )}
              </div>
            )}
          </div>
          <Timeline r={r} />
          {!buyer && <Inspector key={p.version} r={r} k={k} />}
        </div>
        {buyer && demo && <Controls r={r} />}
        <Link className="again" href={buyer ? "/" : "/verify"}>
          {buyer ? "New payment" : "Verify another receipt"}
        </Link>
      </div>
    </Shell>
  );
}
