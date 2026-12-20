<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/logo-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset=".github/assets/logo-light.svg" />
  <img alt="Piike Proof" src=".github/assets/logo-light.svg" width="320" />
</picture>

<br />

**Live, cryptographically signed receipts for crypto-to-Naira payments — so Nigerian merchants never have to trust a buyer's screenshot.**

<br />

[![Live Demo](https://img.shields.io/badge/Live_Demo-Try_Now-0A7B5C?style=for-the-badge&logo=railway&logoColor=white)](https://piike-proof-production.up.railway.app/demo)
[![Base Sepolia](https://img.shields.io/badge/Base_Sepolia-Live_USDC-0052FF?style=for-the-badge&logo=coinbase&logoColor=white)](https://sepolia.basescan.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-4A2040?style=for-the-badge)](./package.json)

![Next.js 16](https://img.shields.io/badge/Next.js_16-121014?style=flat-square&logo=nextdotjs&logoColor=white)
![React 19](https://img.shields.io/badge/React_19-121014?style=flat-square&logo=react&logoColor=61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript_5.9-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS_4-0F172A?style=flat-square&logo=tailwindcss&logoColor=38BDF8)
![viem](https://img.shields.io/badge/viem-121014?style=flat-square&logo=ethereum&logoColor=white)
![Node SQLite](https://img.shields.io/badge/Node_SQLite_+_Drizzle-0A7B5C?style=flat-square&logo=sqlite&logoColor=white)
![Ed25519 WebCrypto](https://img.shields.io/badge/Ed25519-WebCrypto-4A2040?style=flat-square)

<br />

<img src=".github/assets/hero-split.png" alt="Piike Proof dual-phone live demo showing Buyer Night Couture and Merchant Daylight Couture syncing over SSE" width="960" />

</div>

---

## The problem

Fake bank transfer alerts are one of the most expensive day-to-day risks at Nigerian retail counters.

- **Real counter losses:** In **December 2026 in Abeokuta, Nigeria**, two buyers walked off with **₦7.56 million worth of iron rods** after showing a forged bank transfer alert at checkout.
- **National scale:** According to the **Nigeria Inter-Bank Settlement System (NIBSS)**, electronic payment fraud in Nigeria reached **₦25.85 billion across 67,518 reported cases in 2025 alone**.
- **Screenshots prove nothing:** Anyone can edit an HTML receipt, use a fake alert generator app, or flash a cropped transfer screen in under five seconds. When bank SMS alerts are delayed by network congestion, a cashier is forced into a losing choice: hold up the queue or trust the buyer's phone.
- **Crypto-to-Naira introduces a second trap:** When someone pays a local merchant from USDC, there are **two separate settlement legs** — on-chain crypto confirmation and Naira bank settlement. A confirmed blockchain transaction does **not** mean Naira has reached the merchant's bank account. Showing a green "Paid" screen after crypto confirms still exposes merchants to payout delays, failed transfers, or reversals.
- **Merchant onboarding kills adoption:** A hardware store, pharmacy, or restaurant cashier will not create an account, install a new wallet app, or pass KYC just because one customer wants to pay from USDC.

---

## How Piike Proof solves it

Piike Proof removes screenshot trust completely by splitting every payment into two independently verifiable legs and letting **any merchant verify the truth on their own phone with zero signup**.

```mermaid
flowchart LR
    B["Buyer pays USDC (10-digit NUBAN)"] --> L1["Leg 1: Base Sepolia USDC + Basescan"]
    L1 --> HOLD["Amber Hold: Do not release goods"]
    HOLD --> WH["Leg 2: HMAC-SHA512 Naira Webhook"]
    WH --> SIGN["Bind 30-digit NIP ID + Sign Ed25519"]
    SIGN --> SSE["Live SSE + Browser WebCrypto Verify"]
    SIGN --> LOG["Append-Only SQLite Audit Trail"]
```

1. **Zero merchant signup — verify on your own phone:** The buyer receives a QR code and a 4-character proof code (`PK-XXXX`). Instead of tapping a link sent by the buyer, the merchant opens `/verify` on their own phone and types those 4 characters.
2. **Hard amber interlock (`Crypto confirmed ≠ Naira settled`):** Even after Base Sepolia USDC confirms on-chain, the merchant receipt stays locked in an unmistakable amber warning — **Do not release goods.**
3. **Only an authenticated webhook flips green:** A server-side **HMAC-SHA512** verified payout webhook transitions the receipt to **Settled in Naira**, attaches the **30-digit NIP session ID**, signs the canonical JSON with **Ed25519**, and pushes the update live to both phones via **Server-Sent Events (SSE)**.
4. **Offline browser tamper detection:** Every merchant page verifies the Ed25519 signature right inside the browser using WebCrypto against `/.well-known/piike-proof.json`. If a single digit is modified, the browser flags **Signature invalid. Receipt tampered.** instantly.
5. **Built for real Nigerian mobile networks:** The public merchant verification page ships at **38.3 KB gzipped** and cold-loads in **1.2 seconds on slow 4G**, while masking public PII (`ADAOBI O.`, `GTBank ····6789`).

<div align="center">
  <img src=".github/assets/verdict-triptych.png" alt="Three Piike Proof merchant states: Amber Hold, Settled in Naira with 30-digit NIP ID, and Browser WebCrypto Tamper Detection" width="960" />
</div>

---

## 60-second judge walkthrough

You can test the full flow in under a minute using either the **live deployed app** or your **local machine** — every step is identical.

- **Live judge link (fastest):** [`https://piike-proof-production.up.railway.app/demo`](https://piike-proof-production.up.railway.app/demo)
- **Local judge link:** `http://127.0.0.1:3000/demo` *(after running [Local setup](#run-it-locally) below)*

### Step-by-step

1. **Start a payment (Buyer — left phone):**
   Click a preset amount (for example **`₦5,000`**), click **`Use demo account 0123456789`**, wait for **`ADAOBI OKAFOR`** and the 60-second quote lock to appear, then click **`Send ₦5,000`**.
2. **Check the live crypto leg:**
   In ~4 seconds, Piike Proof issues a `PK-XXXX` proof code and QR code. On the live Railway deployment, click the **`Basescan 0x…`** link to inspect the real **Base Sepolia USDC** transaction on-chain.
3. **Verify without signing up (Merchant — right phone):**
   Type the 4 characters after `PK-` into the right phone and click **`Check status`**. Notice two things immediately:
   - The beneficiary account is masked (`ADAOBI O.` / `GTBank ····6789`).
   - Even with crypto confirmed, the banner stays **amber: `Naira in transit · Do not release goods.`**
4. **Fire the Naira settlement webhook:**
   Click **`Settle`** on the Buyer phone (sandbox webhook trigger). Watch **both phones flip green simultaneously over live SSE** to **`Settled in Naira`**, revealing the **30-digit NIP session ID**.
5. **Run the live tamper test:**
   On the Merchant phone, click **`Inspect proof · v4`**, scroll to the signed JSON box, and change one digit (for example `500000` -> `500001`). Browser WebCrypto catches the edit instantly with **`Signature invalid. Receipt tampered.`** Click **`Reset`** to restore `Signature valid`.
6. **Test reversal and the immutable audit trail:**
   Click **`Reverse`** on the Buyer phone. Both screens flip crimson (**`Transfer reversed`**), the verdict card hides the NIP session ID so it cannot be reused at checkout, and expanding **`Live audit`** at the bottom shows the append-only event log (`v1` through `v5`) preserving the full history.

> Read-only sample receipts `/r/PK-8492` (settled) and `/r/PK-000F` (failed) are also available directly without creating a new payment.

---

## What is live today vs. sandbox

We built Piike Proof to be transparent about what runs on real infrastructure today versus what is simulated for safe public judging:

| Capability | Status today | Details |
|---|---|---|
| **Base Sepolia ERC-20 USDC transfer** | **Live on-chain** | Live Railway instance broadcasts real testnet USDC transfers with clickable Basescan links. |
| **Ed25519 signing & WebCrypto tamper check** | **Live in production code** | Deterministic canonical JSON signed server-side; verified in browser via `/.well-known/piike-proof.json`. |
| **Dual-phone real-time sync (SSE)** | **Live in production code** | Instant state push across buyer, merchant, and audit trail (`<500ms`). |
| **Append-only SQLite audit trail** | **Live in production code** | SQLite triggers reject `UPDATE` and `DELETE` on `receipt_events`. |
| **HMAC-SHA512 webhook verification** | **Live in production code** | Constant-time signature verification on `POST /api/webhooks/paystack`. |
| **Naira bank transfer settlement** | **Sandbox adapter** | Uses HMAC-signed sandbox webhooks (`DEMO_MODE=true`) so judges move zero real money; production rail adapter is already structured for `DEMO_MODE=false`. |

---

## Security & cryptographic guarantees

- **Canonical Ed25519 signatures:** Every valid transition signs a deterministic sorted-key JSON payload server-side. Browsers verify both the cryptographic bytes and displayed fields against `/.well-known/piike-proof.json` using native WebCrypto (`@noble/ed25519` fallback for older WebViews).
- **Database-enforced immutability:** SQLite triggers block `UPDATE` and `DELETE` on `receipt_events`, retaining original NIP evidence even if a transfer is later reversed.
- **Authenticated webhooks & state machine:** `POST /api/webhooks/paystack` verifies `x-paystack-signature` (HMAC-SHA512, constant-time compare) before mutating state and rejects out-of-order transitions.
- **Privacy & web hardening:** Public receipts expose only masked beneficiary names (`ADAOBI O.`) and last-4 NUBAN digits (`••••6789`). Routes enforce `X-Frame-Options: SAMEORIGIN`, `Content-Security-Policy: frame-ancestors 'self'`, `X-Content-Type-Options: nosniff`, same-origin `Origin` checks, bounded webhook rejection logs, quote pruning, and per-IP rate / SSE limits.

---

## What we are building next (post-hackathon roadmap)

Piike Proof was architected so the hackathon prototype transitions directly into a production Nigerian merchant rail without rewriting the core verification protocol:

### Phase 1 — Live Naira settlement rails
- Connect the existing `DEMO_MODE=false` payout adapter to live **Paystack Transfer** and **Monnify** settlement webhooks with automatic **NIBSS TSQ (Transaction Status Query)** fallback whenever a webhook omits a 30-digit NIP session ID.
- Enable merchant-side reconciliation against bank statements using exact NIP session ID matching.

### Phase 2 — Counter-grade reach (WhatsApp, SMS & USSD)
- Push signed settlement verdicts straight to merchant **WhatsApp Business** and **SMS** so cashiers do not even have to keep a browser tab open during rush hour.
- Add a lightweight **USSD lookup fallback** (`*code#`) for feature-phone counters and low-signal markets.

### Phase 3 — Base Mainnet & multi-rail liquidity
- Graduate Leg 1 from Base Sepolia to **Base Mainnet** supporting **USDC** and **cNGN**, with automated multi-LP FX quoting, quote-expiry protection, and automatic on-chain refunds if a bank transfer fails.
- Support direct wallet-connect settlement from Base smart wallets alongside sponsored gasless buyer checkout.

### Phase 4 — Retail POS, thermal printers & accounting API
- Ship a lightweight merchant webhook and SDK for Nigerian retail POS terminals and Bluetooth thermal receipt printers so counters can print physical receipts carrying the `PK-XXXX` proof code and QR automatically.
- Expose exportable, cryptographically verifiable audit logs for business accounting and dispute resolution.

---

## Run it locally

Requires **Node.js 22.21 or newer** (`node:sqlite` + native WebCrypto Ed25519).

```sh
git clone https://github.com/darkfallX/Piike-Proof.git
cd Piike-Proof
npm ci
npm run setup
npm run build
npm start -- --hostname 127.0.0.1 --port 3000
```

Open in your browser:
- **Judge split-screen demo:** `http://127.0.0.1:3000/demo`
- **Buyer payout app:** `http://127.0.0.1:3000/`
- **Merchant verification portal:** `http://127.0.0.1:3000/verify`

> Use `npm run build && npm start` for instant `<500ms` SSE updates during live demos. For hot-reload development, run `npm run dev -- --hostname 127.0.0.1`. `npm run setup` creates `.env.local` (or populates any empty signing/webhook keys) without overwriting existing keys. Never commit `.env.local` or `data/`.

### Optional live Base Sepolia & Paystack test rails

By default (`DEMO_MODE=true`), both rails run locally in sandbox mode with zero external credentials required.

- **Hybrid live Base Sepolia leg:** Set `DEMO_RELAYER_PRIVATE_KEY` and `BASE_SEPOLIA_RECEIVER` in `.env.local` (or send a verified `senderTxHash` to `POST /api/payouts`) to broadcast real Base Sepolia ERC-20 USDC transfers with clickable Basescan links while keeping sandbox Naira webhooks.
- **External test mode (`DEMO_MODE=false`):** Point to a separate SQLite path and provide `PAYSTACK_SECRET_KEY` (`sk_test_...`), `DEMO_RELAYER_PRIVATE_KEY`, `BASE_SEPOLIA_RECEIVER`, `BASE_SEPOLIA_RPC_URL`, `FX_RATE_KOBO`, and `FEE_KOBO`.
- **Hosting note:** Run as a single long-lived Node process on persistent disk (Railway, Render, or Fly.io) because SQLite and live SSE streams require stateful Node hosting rather than ephemeral serverless functions.

---

## Verification & test suite

```sh
npm test          # Vitest unit & cryptographic verification tests
npm run typecheck # Strict TypeScript check
npm run build     # Production Next.js + 38.3 KB gzipped merchant bundle
```

To run the full Playwright end-to-end suite against a running local server on port `3217` (or custom `TEST_URL`):

```sh
npm start -- --hostname 127.0.0.1 --port 3217
npx playwright install ffmpeg   # one-time setup
npm run e2e
```

---

## Tech stack

Built with **Next.js 16**, **React 19**, **TypeScript 5.9**, **Tailwind CSS 4**, **viem**, **Drizzle ORM**, **Node.js built-in SQLite & Crypto**, **WebCrypto Ed25519**, **@noble/ed25519**, **Preact** (ultra-lightweight public merchant verifier), **esbuild**, **qrcode.react**, **jsQR**, **Lucide**, **Vitest**, and **Playwright**.
