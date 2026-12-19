import { generateKeyPairSync, randomBytes } from "node:crypto";
import { readFileSync, writeFileSync, existsSync } from "node:fs";

const envPath = ".env.local";
const exists = existsSync(envPath);
let content = readFileSync(exists ? envPath : ".env.example", "utf8");

const needsEd25519 =
  /^PIIKE_ED25519_PRIVATE_KEY_HEX=\s*$/m.test(content) ||
  !/^PIIKE_ED25519_PRIVATE_KEY_HEX=/m.test(content) ||
  /^PIIKE_ED25519_PUBLIC_KEY_HEX=\s*$/m.test(content) ||
  !/^PIIKE_ED25519_PUBLIC_KEY_HEX=/m.test(content);

const needsWebhookSecret =
  /^DEMO_WEBHOOK_SECRET=\s*$/m.test(content) ||
  !/^DEMO_WEBHOOK_SECRET=/m.test(content);

function setKey(src, key, value) {
  const re = new RegExp(`^${key}=.*$`, "m");
  if (re.test(src)) return src.replace(re, `${key}=${value}`);
  return src.replace(/\s*$/, "\n") + `${key}=${value}\n`;
}

if (!exists || needsEd25519 || needsWebhookSecret) {
  if (needsEd25519) {
    const { publicKey, privateKey } = generateKeyPairSync("ed25519");
    const hex = (s) => Buffer.from(s, "base64url").toString("hex");
    content = setKey(
      content,
      "PIIKE_ED25519_PRIVATE_KEY_HEX",
      hex(privateKey.export({ format: "jwk" }).d),
    );
    content = setKey(
      content,
      "PIIKE_ED25519_PUBLIC_KEY_HEX",
      hex(publicKey.export({ format: "jwk" }).x),
    );
  }
  if (needsWebhookSecret) {
    content = setKey(
      content,
      "DEMO_WEBHOOK_SECRET",
      randomBytes(48).toString("hex"),
    );
  }
  writeFileSync(envPath, content, { mode: 0o600 });
  console.log(
    exists
      ? "Filled missing local sandbox keys."
      : "Created local sandbox keys.",
  );
} else {
  console.log("Local sandbox keys already configured.");
}
