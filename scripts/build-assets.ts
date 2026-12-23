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
  // Astryx's own reset (layer "reset"): without it the browser's default margins on headings and lists show through.
  cpSync("node_modules/@astryxdesign/core/src/reset.css", "public/assets/reset.css");
  cpSync("node_modules/@astryxdesign/core/dist/astryx.css", "public/assets/astryx.css");
  // The typeface is Flisk Sans, linked from https://flisk.si/assets/fonts/flisk-sans.css in the page head: no font file is built or served here.
  const { ok, logs } = await buildClient();
  if (!ok) {
    console.error(logs.join("\n"));
    process.exit(1);
  }
}
