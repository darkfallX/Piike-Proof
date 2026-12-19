import { build } from "esbuild";
import { readFileSync } from "node:fs";
// Compile the existing receipt component for the small public entry point.
await build({
  entryPoints: { receipt: "src/merchant.tsx" },
  outdir: "public/merchant",
  bundle: true,
  minify: true,
  format: "esm",
  splitting: false,
  target: "es2020",
  jsx: "automatic",
  jsxImportSource: "preact",
  alias: {
    react: "preact/compat",
    "react/jsx-runtime": "preact/jsx-runtime",
    "next/link": "./src/merchant-link.tsx",
  },
  loader: { ".woff2": "file" },
  external: ["/engraving.svg"],
  define: { "process.env.NODE_ENV": '"production"' },
  plugins: [
    {
      name: "receipt-styles",
      setup(builder) {
        builder.onLoad({ filter: /tokens\.css$/ }, (args) => ({
          loader: "css",
          contents: readFileSync(args.path, "utf8").replace(
            /@import "tailwindcss"[^;]*;/,
            '@import "tailwindcss/preflight.css";',
          ),
        }));
      },
    },
  ],
});
