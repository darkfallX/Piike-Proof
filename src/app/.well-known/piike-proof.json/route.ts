import { keyPair } from "@/lib/store";
export const dynamic = "force-dynamic";
export function GET() {
  return Response.json(
    { issuer: "Piike Proof", keys: [keyPair().info] },
    { headers: { "Cache-Control": "no-store" } },
  );
}
