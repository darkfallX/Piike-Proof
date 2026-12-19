import { canonical, type Receipt, type Key } from "./model";
function decode(x: string) {
  return Uint8Array.from(
    atob(x.replaceAll("-", "+").replaceAll("_", "/")),
    (c) => c.charCodeAt(0),
  );
}
export async function verifyBytes(payload: string, r: Receipt, k: Key) {
  try {
    if (!k.active || k.kid !== r.signingKeyId) return false;
    const bytes = new TextEncoder().encode(payload),
      sig = decode(r.signatureEd25519),
      raw = decode(k.publicKeyJwk.x!);
    try {
      const key = await crypto.subtle.importKey("raw", raw, "Ed25519", false, [
        "verify",
      ]);
      return await crypto.subtle.verify("Ed25519", key, sig, bytes);
    } catch {
      const [ed, { sha512 }] = await Promise.all([
        import("@noble/ed25519"),
        import("@noble/hashes/sha2.js"),
      ]);
      ed.hashes.sha512 = sha512;
      return ed.verify(sig, bytes, raw, { zip215: false });
    }
  } catch {
    return false;
  }
}
export async function verifyReceipt(r: Receipt, k: Key, code: string) {
  return (
    r.payload.proofCode === code &&
    canonical(r.payload) === r.canonicalPayload &&
    (await verifyBytes(r.canonicalPayload, r, k))
  );
}
