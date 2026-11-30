// Builds everything a deploy serves from public/assets with no network and no paid service: the Astryx stylesheet and the browser
// bundle (client.js) that makes the pages interactive. Run by `wrangler dev` and `wrangler deploy` through [build] in wrangler.toml.
import { cpSync, mkdirSync } from "node:fs";

export async function buildClient(outdir = "public/assets"): Promise<{ ok: boolean; logs: string[] }> {
  mkdirSync(outdir, { recursive: true });
  const res = await Bun.build({
    entrypoints: ["src/client/entry.tsx"], outdir, naming: "client.js", target: "browser", format: "esm", minify: true, sourcemap: "none",
    define: { "process.env.NODE_ENV": '"production"' },
  });
  return { ok: res.success, logs: res.logs.map(String) };
}

if (import.meta.main) {
  mkdirSync("public/assets", { recursive: true });
  cpSync("node_modules/@astryxdesign/core/dist/astryx.css", "public/assets/astryx.css");
  const { ok, logs } = await buildClient();
  if (!ok) {
    console.error(logs.join("\n"));
    process.exit(1);
  }
}
