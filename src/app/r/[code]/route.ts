import { codePattern } from "@/lib/model";
export const dynamic = "force-dynamic";
// Keep framework hydration off the public, bandwidth-sensitive merchant route.
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ code: string }> },
) {
  const code = (await params).code.toUpperCase();
  const preload = codePattern.test(code)
    ? '<link rel="preload" as="fetch" crossorigin href="/api/receipts/' +
      code +
      '">'
    : "";
  return new Response(
    `<!doctype html><html lang="en"><head>
 <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
 <meta name="robots" content="noindex,nofollow"><title>Verify receipt | Piike Proof</title>
 <link rel="icon" href="/icon.svg"><link rel="stylesheet" href="/merchant/receipt.css">
 <link rel="preload" as="fetch" crossorigin href="/.well-known/piike-proof.json">${preload}
 <script type="module" src="/merchant/receipt.js"></script></head>
 <body data-demo="${process.env.DEMO_MODE === "true"}"><div id="root"><main>Verifying receipt…</main></div></body></html>`,
    {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
        "X-Frame-Options": "SAMEORIGIN",
        "Content-Security-Policy": "frame-ancestors 'self'",
        "X-Content-Type-Options": "nosniff",
        "Permissions-Policy": "camera=(self)",
      },
    },
  );
}
