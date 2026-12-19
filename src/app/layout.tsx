import "@fontsource-variable/inter";
import "@fontsource-variable/plus-jakarta-sans";
import "@fontsource-variable/jetbrains-mono";
import "@/styles/tokens.css";
import { Environment } from "@/ui/shared";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Piike Proof",
  description: "Send a test payment and verify its signed receipt.",
  robots: { index: false, follow: false },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Environment demo={process.env.DEMO_MODE === "true"}>
          {children}
        </Environment>
      </body>
    </html>
  );
}
