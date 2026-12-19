"use client";
import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import {
  Timer,
  ChevronDown,
  Landmark,
  CircleCheck,
  LoaderCircle,
  LockKeyhole,
  RefreshCw,
} from "lucide-react";
import { Shell, Tear, useDemo, api } from "./shared";
import { banks, amount, cost, type Bank, type Quote } from "@/lib/model";
export default function Composer() {
  const demo = useDemo(),
    router = useRouter();
  const [value, setValue] = useState("45000"),
    [bank, setBank] = useState(demo ? "058" : ""),
    [number, setNumber] = useState("");
  const [options, setOptions] = useState<Bank[]>(demo ? banks : []),
    [rate, setRate] = useState(demo ? 154000 : 0),
    [fee, setFee] = useState(demo ? 15000 : 0);
  const [quote, setQuote] = useState<Quote>(),
    [error, setError] = useState(""),
    [bankError, setBankError] = useState(""),
    [loading, setLoading] = useState(false),
    [sending, setSending] = useState(false),
    [left, setLeft] = useState(60),
    [nonce, refresh] = useState(0);
  const lock = useRef(false);
  const kobo = Number(value) * 100,
    valid = kobo >= 100000 && kobo <= 500000000,
    ready = valid && !!bank && number.length === 10;
  useEffect(() => {
    if (!demo) {
      setBankError("");
      api("banks")
        .then((d) => {
          setOptions(d.banks);
          setRate(d.fxRateKoboPerUsd);
          setFee(d.feeKobo);
        })
        .catch((e) => setBankError(e.message));
    }
  }, [demo, nonce]);
  useEffect(() => {
    let active = true;
    setQuote(undefined);
    setError("");
    setLeft(60);
    setLoading(ready);
    if (!ready) return;
    const timer = setTimeout(async () => {
      try {
        const q = await api("payouts/resolve-account", {
          ngnAmountKobo: kobo,
          accountNumber: number,
          bankCode: bank,
          cryptoAsset: "USDC",
        });
        if (active) {
          setQuote(q);
          setRate(q.fxRateKoboPerUsd);
          setFee(q.feeKobo);
        }
      } catch (e) {
        if (active) setError((e as Error).message);
      } finally {
        if (active) setLoading(false);
      }
    }, 350);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [ready, kobo, bank, number, nonce]);
  useEffect(() => {
    if (!quote) return;
    const timer = setInterval(
      () =>
        setLeft(
          Math.max(
            0,
            Math.ceil((Date.parse(quote.quoteExpiresAt) - Date.now()) / 1000),
          ),
        ),
      250,
    );
    return () => clearInterval(timer);
  }, [quote]);
  const expired = !!quote && left === 0;
  async function send() {
    if (!ready || !quote || expired || lock.current) return;
    lock.current = true;
    setSending(true);
    setError("");
    try {
      const result = await api("payouts", {
        quoteId: quote.quoteId,
        bankCode: bank,
        accountNumber: number,
        ngnAmountKobo: kobo,
        cryptoAsset: "USDC",
        idempotencyKey: quote.quoteId,
      });
      window.parent.postMessage({ piike: result.proofCode }, location.origin);
      router.push("/pay/" + result.proofCode);
    } catch (e) {
      setError((e as Error).message);
      lock.current = false;
      setSending(false);
    }
  }
  const units = rate && valid ? cost(kobo, fee, rate) : "0";
  return (
    <Shell>
      <div className="content composer">
        <h1>Pay any bank</h1>
        <p className="lead">
          Signed crypto-to-Naira receipts merchants verify without an account.
        </p>
        <form
          className="paper"
          onSubmit={(e) => {
            e.preventDefault();
            if (expired) refresh((n) => n + 1);
            else void send();
          }}
        >
          <fieldset disabled={sending}>
            <div className="pad top">
              <label htmlFor="amount">Recipient gets</label>
              <div className={"amount " + (value.length >= 7 ? "small" : "")}>
                <span>₦</span>
                <input
                  id="amount"
                  aria-label="Amount in Naira"
                  autoComplete="off"
                  inputMode="numeric"
                  placeholder="0"
                  onFocus={(e) => e.target.select()}
                  onKeyDown={(e) => {
                    if ([".", ",", "e", "E", "-", "+"].includes(e.key))
                      e.preventDefault();
                  }}
                  value={value ? Number(value).toLocaleString("en-US") : ""}
                  onChange={(e) => {
                    const whole = e.target.value.split(".")[0] ?? "";
                    setValue(
                      whole
                        .replace(/\D/g, "")
                        .replace(/^0+/, "")
                        .slice(0, 8),
                    );
                  }}
                />
                <div className="currency">
                  <i />
                  NGN
                </div>
              </div>
              <div className="quick">
                {[5000, 20000, 45000, 150000].map((n) => (
                  <button
                    type="button"
                    aria-pressed={Number(value) === n}
                    key={n}
                    onClick={() => setValue(String(n))}
                  >
                    {amount(n * 100)}
                  </button>
                ))}
              </div>
              {value && !valid && (
                <p role="alert">Enter ₦1,000 to ₦5,000,000.</p>
              )}
              <div className="fund">
                <div className="coin" aria-hidden>
                  <span>$</span>
                  <i />
                </div>
                <div>
                  <strong>USDC</strong>
                  <small>Base Sepolia</small>
                </div>
                <div className="ml-auto text-right">
                  <strong className="mono" title={units + " base units"}>
                    {valid && rate
                      ? (Number(units) / 1e6).toLocaleString("en-US", {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })
                      : "0.00"}{" "}
                    USDC
                  </strong>
                  <small>Total cost</small>
                </div>
              </div>
              <div className="rate">
                <span>
                  Rate <b>{rate ? amount(rate, true) : "…"}</b>
                </span>
                <span>
                  Fee <b>{amount(fee)}</b>
                </span>
                <span
                  className={"clock " + (expired ? "expired" : "")}
                  title="Quote locks for 60 seconds after account resolution"
                >
                  <Timer />
                  {left === 60
                    ? "01:00"
                    : "00:" + String(left).padStart(2, "0")}
                </span>
              </div>
            </div>
            <Tear />
            <div className="pad bottom">
              <label htmlFor="bank">Recipient bank</label>
              <div className="well">
                {bank === "058" ? <span className="gt">GT</span> : <Landmark />}
                <select
                  id="bank"
                  value={bank}
                  onChange={(e) => setBank(e.target.value)}
                >
                  <option value="">Select bank</option>
                  {options.map((b) => (
                    <option value={b.code} key={b.code}>
                      {b.name}
                    </option>
                  ))}
                </select>
                <ChevronDown />
              </div>
              <label htmlFor="number">Account number</label>
              <input
                className="well mono"
                id="number"
                inputMode="numeric"
                autoComplete="off"
                placeholder="10-digit account number"
                value={number}
                aria-invalid={!!error}
                onChange={(e) =>
                  setNumber(e.target.value.replace(/\D/g, "").slice(0, 10))
                }
              />
              <div className="feedback" aria-live="polite">
                {error || bankError ? (
                  <p role="alert">{error || bankError}</p>
                ) : expired ? (
                  <p role="alert">Quote expired</p>
                ) : loading ? (
                  <span className="skeleton" />
                ) : quote ? (
                  <span className="resolved">
                    <CircleCheck />
                    {quote.accountName}
                  </span>
                ) : demo ? (
                  <button
                    type="button"
                    onClick={() => {
                      setBank("058");
                      setNumber("0123456789");
                    }}
                  >
                    Use demo account <span className="mono">0123456789</span>
                  </button>
                ) : null}
              </div>
              <button
                className="primary"
                disabled={!expired && (!quote || loading || sending || !ready)}
              >
                {expired ? (
                  <>
                    <RefreshCw />
                    Refresh quote
                  </>
                ) : sending || loading ? (
                  <>
                    <LoaderCircle className="spin" />
                    {loading ? "Confirming account" : "Sending"}
                  </>
                ) : (
                  <>
                    <LockKeyhole />
                    Send {amount(kobo)}
                  </>
                )}
              </button>
            </div>
          </fieldset>
        </form>
      </div>
    </Shell>
  );
}
