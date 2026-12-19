# Piike Proof

Verifiable dual-leg payment receipts for Nigerian checkout. A buyer pays any 10-digit Nigerian bank account from USDC and gets a QR code plus a short `PK-XXXX` proof code. The merchant opens `/verify` on their own phone without creating an account and watches the Ed25519-signed receipt move from crypto confirmation through Naira payout to settlement.

Repository: [github.com/darkfallX/Piike-Proof](https://github.com/darkfallX/Piike-Proof)

## Quick start

Requires **Node.js 22.21 or newer** (`node:sqlite` + WebCrypto Ed25519).

```sh
git clone https://github.com/darkfallX/Piike-Proof.git
cd Piike-Proof
npm ci
npm run setup
npm run build
npm start -- --hostname 127.0.0.1 --port 3000
```

Open:
- Judge split-screen stage: `http://127.0.0.1:3000/demo`
- Buyer payout composer: `http://127.0.0.1:3000/`
- Merchant lookup portal: `http://127.0.0.1:3000/verify`

> Use `npm run build && npm start` above for instant `<500ms` SSE updates during live demos. For hot-reload development, run `npm run dev -- --hostname 127.0.0.1`. `npm run setup` creates `.env.local` or fills any empty signing/webhook keys without overwriting existing values. Never commit `.env.local` or `data/`.

## Demo walkthrough

1. Open `http://127.0.0.1:3000/demo`. On the **Buyer** phone, select **Use demo account `0123456789`**, wait for `ADAOBI OKAFOR` and the 60-second quote lock, then select **Send ₦45,000**.
2. Enter the 4 characters after `PK-` on the **Merchant** phone and select **Check status**.
3. Wait ~4.6 seconds while the simulated crypto and payout stages advance (`Initiated` -> `Crypto confirmed` -> `Naira in transit`). The amber banner warns **Do not release goods.** Once Naira processing starts, **Settle** and **Fail** appear on the Buyer phone.
4. Select **Settle**. Both screens flip live to **Settled in Naira** with a 30-digit NIP session ID.
5. Expand **Live audit** at the bottom, then open **Inspect proof** on the Merchant receipt and edit one digit in the canonical JSON to watch client-side WebCrypto reject the tampered payload immediately.
6. Select **Reverse** to see the receipt flip crimson, hide the NIP session ID on the verdict card, and retain the settled NIP session ID in the append-only audit trail.
7. Read-only sample receipts `/r/PK-8492` (settled) and `/r/PK-000F` (failed) initialize automatically on first visit.

## Cryptographic & security guarantees

- **Canonical Ed25519 signing:** Every valid state transition signs a deterministic sorted-key JSON payload server-side. Browsers verify the bytes and displayed fields against `/.well-known/piike-proof.json` using native WebCrypto (`@noble/ed25519` fallback for older WebViews).
- **Append-only audit trail:** SQLite triggers block `UPDATE` and `DELETE` on `receipt_events`, and settled NIP session IDs are preserved in event evidence even after a reversal.
- **Authenticated webhooks:** `POST /api/webhooks/paystack` verifies `x-paystack-signature` (HMAC-SHA512, constant-time comparison) before any state mutation and enforces strict server-side state transitions.
- **PII masking & hardening:** Public receipts expose only masked beneficiary names (`ADAOBI O.`) and last-4 NUBAN digits (`••••6789`). Routes enforce `X-Frame-Options: SAMEORIGIN`, `Content-Security-Policy: frame-ancestors 'self'`, `X-Content-Type-Options: nosniff`, same-origin `Origin` checks, bounded webhook rejection logs, quote pruning, and per-IP rate / SSE stream limits.

## Optional Base Sepolia & Paystack test rails

By default (`DEMO_MODE=true`), both rails run locally in sandbox mode with no real funds.

- **Hybrid Base Sepolia on-chain leg:** You can configure `DEMO_RELAYER_PRIVATE_KEY` + `BASE_SEPOLIA_RECEIVER` in `.env.local` (or send a verified `senderTxHash` to `POST /api/payouts`) to attach a real Base Sepolia ERC-20 USDC transfer and clickable Basescan link while keeping sandbox Naira webhooks.
- **External test mode (`DEMO_MODE=false`):** Use a separate SQLite path and provide `PAYSTACK_SECRET_KEY` (`sk_test_...`), `DEMO_RELAYER_PRIVATE_KEY`, `BASE_SEPOLIA_RECEIVER`, `BASE_SEPOLIA_RPC_URL`, `FX_RATE_KOBO`, and `FEE_KOBO`. When a Paystack `transfer.success` webhook omits `session.id`, the handler queries `GET /transfer/{transfer_code}` before deciding whether a 30-digit NIP session ID is present.

Run a single long-lived Node process on a persistent disk (SQLite + SSE are designed for stateful Node hosting, not serverless functions). Never deploy demo controls or an unauthenticated relayer to public production traffic.

## Verification checks

```sh
npm test
npm run typecheck
npm run build
npm start -- --hostname 127.0.0.1 --port 3217
```

With Chrome installed and the server running on port `3217` (or set `TEST_URL`), run `npx playwright install ffmpeg` once and then `npm run e2e`.

## Credits

Built with Next.js, React, TypeScript, Tailwind CSS, Lucide, Fontsource (Inter, Plus Jakarta Sans, JetBrains Mono), Drizzle ORM, Node SQLite & Crypto, WebCrypto, Noble Ed25519 & Hashes, viem, qrcode.react, jsQR, Preact, esbuild, Playwright, Prettier, and Vitest.
