"use client";
import { createContext, useContext, useState, useEffect } from "react";
import Link from "next/link";
import {
  PanelsTopLeft,
  ScanLine,
  ShieldCheck,
  Wallet,
  Copy,
  Check,
} from "lucide-react";
const Mode = createContext(false);
export function Environment({
  demo,
  children,
}: {
  demo: boolean;
  children: React.ReactNode;
}) {
  return <Mode.Provider value={demo}>{children}</Mode.Provider>;
}
export const useDemo = () => useContext(Mode);
export async function api(path: string, body?: object) {
  const res = await fetch("/api/" + path, {
    cache: "no-store",
    ...(body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {}),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error?.message || "Please retry.");
  return data;
}
export function Logo() {
  return (
    <Link className="logo" href="/" aria-label="Piike Proof home">
      <svg width="34" height="36" viewBox="0 0 36 36" aria-hidden="true">
        <path
          d="M3 32V8l9-5v24zM15 3h8a10 10 0 0 1 0 20h-8v-8h8a2 2 0 1 0 0-4h-8Z"
          fill="currentColor"
        />
        <path fill="currentColor" opacity=".6" d="M15 26h9l-9 6z" />
      </svg>
      <span>PIIKE</span> Proof
    </Link>
  );
}
export function Shell({
  light = false,
  children,
  live,
}: {
  light?: boolean;
  children: React.ReactNode;
  live?: boolean;
}) {
  const demo = useDemo();
  const [embed, setEmbed] = useState(false);
  useEffect(() => {
    setEmbed(window.self !== window.top);
  }, []);
  return (
    <div
      className={"shell " + (light ? "light " : "") + (embed ? "embed" : "")}
    >
      <div className="engraving" aria-hidden="true" />
      <header>
        <div className="nav">
          <div className="brand">
            <Logo />
            <span className="network">
              <i />
              Base Sepolia
            </span>
          </div>
          <nav>
            {live !== undefined ? (
              <span className={"live " + (live ? "" : "lost")}>
                <i />
                {live ? "Live" : "Reconnecting"}
              </span>
            ) : null}
            {!embed && (
              <>
                <Link
                  className={live !== undefined ? "hide-small" : ""}
                  href={light ? "/" : "/verify"}
                >
                  {light ? <Wallet /> : <ScanLine />}
                  {light ? "Send payment" : "Verify receipt"}
                </Link>
                <Link
                  className="outline stageLink"
                  href="/demo"
                  aria-label="Demo split view"
                >
                  <PanelsTopLeft />
                  <span>Demo split view</span>
                </Link>
              </>
            )}
          </nav>
        </div>
      </header>
      <main>
        {children}
        <div className="foot">
          <ShieldCheck />
          {demo ? "Sandbox demo" : "Test mode"}
          <b>·</b>No real money moves
        </div>
      </main>
    </div>
  );
}
export function CopyButton({ text, label }: { text: string; label?: string }) {
  const [msg, set] = useState("");
  return (
    <button
      type="button"
      className={label ? "outline" : "copy"}
      aria-label={label || "Copy session ID"}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          set("Copied");
        } catch {
          set("Select to copy");
        }
        setTimeout(() => set(""), 1800);
      }}
    >
      {msg === "Copied" ? <Check /> : <Copy />}
      {msg && label ? msg : label}
    </button>
  );
}
export function Tear() {
  return <div aria-hidden className="tear" />;
}
