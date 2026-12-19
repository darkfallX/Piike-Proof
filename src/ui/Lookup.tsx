"use client";
import { useState, useEffect, useRef } from "react";
import { ScanLine, ShieldCheck, X, ReceiptText } from "lucide-react";
import { useDemo, Shell, Tear } from "./shared";
import { verifyReceipt } from "@/lib/verify";
import { codePattern, type Key } from "@/lib/model";
export async function getKey(): Promise<Key> {
  const response = await fetch("/.well-known/piike-proof.json", {
    cache: "no-store",
  });
  if (!response.ok) throw Error("Key unavailable");
  return (await response.json()).keys[0];
}
function Scanner({ close }: { close: () => void }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let stop = false,
      stream: MediaStream | undefined,
      timer: ReturnType<typeof setTimeout>;
    async function open() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment" },
        });
        if (stop || !ref.current) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        const video = ref.current;
        video.srcObject = stream;
        await video.play();
        const { default: scan } = await import("jsqr");
        const canvas = document.createElement("canvas"),
          ctx = canvas.getContext("2d", { willReadFrequently: true })!;
        function frame() {
          if (stop) return;
          const w = (canvas.width = 480),
            h = (canvas.height = Math.round(
              (w * video.videoHeight) / video.videoWidth,
            ));
          ctx.drawImage(video, 0, 0, w, h);
          const result = scan(ctx.getImageData(0, 0, w, h).data, w, h);
          if (result) {
            const code = result.data.match(
              /(?:^|\/r\/)(PK-[A-Z0-9]{4})$/i,
            )?.[1];
            if (code) {
              location.assign("/r/" + code.toUpperCase());
              return;
            }
            setError("Unrecognized QR. Enter the code instead.");
          }
          timer = setTimeout(frame, 200);
        }
        frame();
      } catch {
        setError("Camera unavailable. Enter the code instead.");
      }
    }
    void open();
    return () => {
      stop = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);
  return (
    <div className="scanner">
      <video muted playsInline ref={ref} />
      {error && <p role="alert">{error}</p>}
      <button onClick={close}>
        <X />
        Close scanner
      </button>
    </div>
  );
}
function Offline() {
  const [key, setKey] = useState<Key>(),
    [value, setValue] = useState(""),
    [result, setResult] = useState("");
  useEffect(() => {
    getKey()
      .then(setKey)
      .catch(() => setResult("Connect to load the verification key."));
  }, []);
  async function check() {
    try {
      const dto = JSON.parse(value);
      if (!key || !(await verifyReceipt(dto, key, dto.payload.proofCode)))
        throw Error();
      setResult("Valid signature. Current payment status unknown.");
    } catch {
      setResult("Invalid receipt or signature.");
    }
  }
  return (
    <div className="offline">
      <label htmlFor="json">Signed receipt JSON</label>
      <textarea
        id="json"
        value={value}
        onChange={(e) => {
          setValue(e.target.value);
          setResult("");
        }}
        placeholder="Paste the signed receipt here"
      />
      <button className="primary" disabled={!key || !value} onClick={check}>
        Verify offline
      </button>
      <p role="status">{result}</p>
    </div>
  );
}
export default function Lookup() {
  const demo = useDemo();
  const [code, setCode] = useState(""),
    [scan, setScan] = useState(false),
    [offline, setOffline] = useState(false);
  return (
    <Shell light>
      <div className="content lookup">
        <h1>Verify a receipt</h1>
        <div className="paper">
          <div className="pad">
            <div className="tabs">
              <button aria-pressed={!offline} onClick={() => setOffline(false)}>
                <ReceiptText />
                Proof code
              </button>
              <button aria-pressed={offline} onClick={() => setOffline(true)}>
                <ShieldCheck />
                Offline JSON
              </button>
            </div>
            {offline ? (
              <Offline />
            ) : scan ? (
              <Scanner close={() => setScan(false)} />
            ) : (
              <>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (codePattern.test("PK-" + code))
                      location.assign("/r/PK-" + code);
                  }}
                >
                  <label htmlFor="code">Enter proof code</label>
                  <div className="segments">
                    <b>PK-</b>
                    {[0, 1, 2, 3].map((i) => (
                      <span key={i}>{code[i] || ""}</span>
                    ))}
                    <input
                      id="code"
                      autoComplete="off"
                      value={code}
                      onChange={(e) =>
                        setCode(
                          e.target.value
                            .toUpperCase()
                            .replace(/^PK-/, "")
                            .replace(/[^A-Z0-9]/g, "")
                            .slice(0, 4),
                        )
                      }
                    />
                  </div>
                  <button className="primary" disabled={code.length !== 4}>
                    Check status
                  </button>
                </form>
                <button className="outline wide" onClick={() => setScan(true)}>
                  <ScanLine />
                  Scan QR
                </button>
              </>
            )}
          </div>
          {demo && !offline && (
            <>
              <Tear />
              <div className="samples">
                <span>Demo receipts</span>
                <a href="/r/PK-8492">Settled</a>
                <a href="/r/PK-000F">Failed</a>
              </div>
            </>
          )}
        </div>
      </div>
    </Shell>
  );
}
