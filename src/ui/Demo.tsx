"use client";
import { useState, useEffect, useRef } from "react";
import { Logo } from "./shared";
import { useReceipt } from "./useReceipt";
import { codePattern, time } from "@/lib/model";
import { Activity, RotateCcw } from "lucide-react";
export default function Demo() {
  const [code, setCode] = useState(""),
    [right, show] = useState(false);
  const buyer = useRef<HTMLIFrameElement>(null);
  const { current } = useReceipt(code);
  useEffect(() => {
    function update(e: MessageEvent) {
      if (
        e.origin === location.origin &&
        buyer.current?.contentWindow === e.source &&
        codePattern.test(e.data?.piike)
      )
        setCode(e.data.piike);
    }
    window.addEventListener("message", update);
    return () => window.removeEventListener("message", update);
  }, []);
  return (
    <div className="stage">
      <div className="nav">
        <Logo />
        <button className="outline" onClick={() => location.reload()}>
          <RotateCcw />
          Restart demo
        </button>
      </div>
      <div className={"phones " + (right ? "right" : "")}>
        <section>
          <button onClick={() => show(false)}>Buyer</button>
          <iframe title="Buyer" ref={buyer} src="/" />
        </section>
        <section>
          <button onClick={() => show(true)}>Merchant</button>
          <iframe title="Merchant" allow="camera" src="/verify" />
        </section>
      </div>
      <details className="audit">
        <summary>
          <Activity />
          Live audit {code && " · " + code}{" "}
          {current && " · v" + current.r.payload.version}
        </summary>
        {current ? (
          current.r.events.map((e) => (
            <p key={e.version}>
              {time(e.createdAt)} · v{e.version} · {e.toStatus} ·{" "}
              {e.source === "RAIL_WEBHOOK" ? "Webhook HMAC verified" : e.source}{" "}
              ·{" "}
              {e.version === current.r.payload.version
                ? "Ed25519 verified"
                : "Append-only log"}
            </p>
          ))
        ) : (
          <p>Waiting for a buyer payment</p>
        )}
      </details>
    </div>
  );
}
