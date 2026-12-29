import * as esbuild from "esbuild";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const args = new Set(process.argv.slice(2));
const uiOnly = args.has("--ui-only");

async function buildUI() {
  const htmlTemplatePath = path.join(__dirname, "src", "ui", "app.html");
  const uiEntryPath = path.join(__dirname, "src", "ui", "app.ts");
  const outHtmlPath = path.join(__dirname, "dist", "ui", "app.html");

  const template = fs.readFileSync(htmlTemplatePath, "utf8");

  const result = await esbuild.build({
    entryPoints: [uiEntryPath],
    bundle: true,
    format: "esm",
    platform: "browser",
    target: ["es2022"],
    minify: true,
    write: false,
  });

  const jsCode = result.outputFiles[0].text;
  // Escape closing script tags inside string literals if any exist
  const safeJs = jsCode.replace(/<\/script>/gi, "<\\/script>");
  const finalHtml = template.replace(
    "<!-- __INLINE_APP_SCRIPT__ -->",
    `<script type="module">\n${safeJs}\n</script>`
  );

  fs.mkdirSync(path.dirname(outHtmlPath), { recursive: true });
  fs.writeFileSync(outHtmlPath, finalHtml, "utf8");
  const sizeKb = (Buffer.byteLength(finalHtml, "utf8") / 1024).toFixed(1);
  console.log(`[build:ui] Tek dosya MCP-UI arayuzu olusturuldu: dist/ui/app.html (${sizeKb} KB)`);
}

async function buildServer() {
  const tscBin = path.join(
    __dirname,
    "node_modules",
    "typescript",
    "bin",
    "tsc"
  );
  execFileSync(process.execPath, [tscBin, "--noEmit"], {
    cwd: __dirname,
    stdio: "inherit",
  });

  await esbuild.build({
    entryPoints: [path.join(__dirname, "src", "index.ts")],
    outfile: path.join(__dirname, "dist", "index.js"),
    bundle: true,
    platform: "node",
    format: "esm",
    target: ["node20"],
    packages: "external",
    banner: {
      js: "#!/usr/bin/env node",
    },
  });

  console.log("[build:server] MCP sunucusu derlendi: dist/index.js");
}

await buildUI();
if (!uiOnly) {
  await buildServer();
}
