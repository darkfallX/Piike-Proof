import { useState, useEffect } from "react";
import { type Key, type Receipt, codePattern } from "@/lib/model";
import { verifyReceipt } from "@/lib/verify";
export function useReceipt(code: string) {
  const [current, set] = useState<{ r: Receipt; k: Key }>(),
    [live, setLive] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    set(undefined);
    setLive(false);
    setError("");
    if (!code) return;
    if (!codePattern.test(code)) {
      setError("Receipt not found");
      return;
    }
    let stopped = false,
      es: EventSource | undefined,
      version = 0,
      retry: ReturnType<typeof setTimeout>;
    const url = "/api/receipts/" + code;
    let attempt = 0;
    async function start() {
      if (stopped) return;
      const token = ++attempt;
      clearTimeout(retry);
      es?.close();
      const stale = () => stopped || token !== attempt;
      try {
        const key = fetch("/.well-known/piike-proof.json")
          .then(async (response) => (await response.json()).keys[0] as Key)
          .catch(() => undefined);
        const res = await fetch(url);
        if (stale()) return;
        if (res.status === 404) {
          if (!stopped) setError("Receipt not found");
          return;
        }
        if (!res.ok) throw Error();
        const source = new EventSource(url + "/stream");
        es = source;
        async function apply(r: Receipt) {
          const k = await key;
          if (!k) throw Error("Key unavailable");
          if (stale() || r.payload.version < version) return;
          const ok = await verifyReceipt(r, k, code);
          if (stale() || r.payload.version < version) return;
          if (!ok) {
            setError("Signature invalid. Receipt tampered.");
            set(undefined);
            return;
          }
          version = r.payload.version;
          set({ r, k });
          setError("");
        }
        source.addEventListener("receipt_updated", async (e) => {
          try {
            await apply(JSON.parse(e.data));
            if (!stale()) setLive(source.readyState === 1 && navigator.onLine);
          } catch {
            if (!stale()) setLive(false);
          }
        });
        source.onerror = () => {
          if (stale()) return;
          setLive(false);
          if (source.readyState === 2) retry = setTimeout(start, 3000);
        };
        await apply(await res.json());
      } catch {
        if (!stale()) {
          es?.close();
          setLive(false);
          setError("Connection lost. Retrying…");
          retry = setTimeout(start, 3000);
        }
      }
    }
    const lost = () => {
      ++attempt;
      clearTimeout(retry);
      es?.close();
      setLive(false);
    };
    window.addEventListener("offline", lost);
    window.addEventListener("online", start);
    void start();
    return () => {
      stopped = true;
      clearTimeout(retry);
      es?.close();
      window.removeEventListener("offline", lost);
      window.removeEventListener("online", start);
    };
  }, [code]);
  return {
    current: current?.r.payload.proofCode === code ? current : undefined,
    live,
    error,
  };
}
