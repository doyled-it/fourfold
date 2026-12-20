// Build the static site into web/dist. No framework, no third party scripts.
//   node build.mjs           one build
//   node build.mjs --watch   rebuild on change
import { build, context } from "esbuild";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const here = dirname(fileURLToPath(import.meta.url));
const dist = join(here, "dist");
const assets = join(dist, "assets");
const brand = resolve(here, "../assets/brand");
const palette = JSON.parse(readFileSync(join(brand, "palette.json"), "utf8"));
const series = JSON.parse(readFileSync(join(here, "src/ui/series.json"), "utf8"));

/** Colour tokens from the brand palette and the compare series, prepended to the stylesheet. */
function paletteCss() {
  const hues = Object.entries(palette.source).map(([name, hex]) => `  --hue-${name}: ${hex};`);
  const seriesVars = (theme) => series[theme].map((hex, i) => `  --series-${i + 1}: ${hex};`);
  return [
    "/* Generated from assets/brand/palette.json and src/ui/series.json by build.mjs. */",
    ":root {",
    ...hues,
    `  --tint-red: ${palette.quadrants.auth_left};`,
    `  --tint-blue: ${palette.quadrants.auth_right};`,
    `  --tint-green: ${palette.quadrants.lib_left};`,
    `  --tint-yellow: ${palette.quadrants.lib_right};`,
    `  --quad-alpha-light: ${palette.alpha};`,
    `  --plot-bg-light: ${palette.background};`,
    ...seriesVars("light"),
    "}",
    "@media (prefers-color-scheme: dark) {",
    '  :root:not([data-theme="light"]) {',
    ...seriesVars("dark").map((l) => `  ${l}`),
    "  }",
    "}",
    ':root[data-theme="dark"] {',
    ...seriesVars("dark"),
    "}",
    "",
  ].join("\n");
}

/** The brand mark as an inline SVG whose colours come from CSS classes. */
function markSvg() {
  const src = readFileSync(join(brand, "fourfold-mark.svg"), "utf8");
  const hueOf = Object.fromEntries(
    Object.entries({ auth_left: "red", auth_right: "blue", lib_left: "green", lib_right: "yellow" }).map(([q, hue]) => [
      palette.quadrants[q].toLowerCase(),
      hue,
    ]),
  );
  const rects = [...src.matchAll(/<rect\b([^>]*)\/>/g)].map(([, attrs]) => {
    const get = (n) => attrs.match(new RegExp(`\\b${n}="([^"]*)"`))?.[1];
    const hue = hueOf[(get("fill") ?? "").toLowerCase()];
    if (!hue) throw new Error(`mark colour ${get("fill")} is not in palette.json`);
    return `<rect class="mark-q mark-${hue}" x="${get("x")}" y="${get("y")}" width="${get("width")}" height="${get("height")}" rx="${get("rx") ?? 0}"/>`;
  });
  if (rects.length !== 4) throw new Error("fourfold-mark.svg should have four rects");
  return `<svg class="mark" viewBox="0 0 64 64" role="img" aria-label="fourfold mark"><rect class="mark-bg" x="0" y="0" width="64" height="64" rx="8"/>${rects.join("")}</svg>`;
}

function indexHtml() {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="description" content="A model answers two political questionnaires as the author of your text, several times in shuffled order. fourfold shows the point and how far to trust it.">
<title>fourfold</title>
<link rel="icon" href="favicon.svg" type="image/svg+xml">
<link rel="icon" href="favicon.ico" sizes="48x48">
<link rel="apple-touch-icon" href="apple-touch-icon.png">
<link rel="stylesheet" href="assets/app.css">
</head>
<body>
<header class="site-header">
${markSvg()}
<h1>fourfold</h1>
<div id="theme-slot"></div>
<p class="tagline">A model answers two political questionnaires as the author of your text, several times in shuffled order, and fourfold shows the point and how far the runs and the evidence let you trust it.</p>
</header>
<noscript><p class="noscript">fourfold runs in your browser, so it needs JavaScript. Turn JavaScript on for this page and reload.</p></noscript>
<div id="views-slot" class="views-slot"></div>
<main>
<div id="app"></div>
<div id="compare" hidden></div>
</main>
<script type="module" src="assets/main.js"></script>
</body>
</html>
`;
}

const gz = (file) => gzipSync(readFileSync(file)).length;
const kb = (n) => `${(n / 1024).toFixed(1)} KB`;

/** Static imports of the entry chunk, followed transitively. These load before the page works. */
function initialFiles(metafile) {
  const outputs = metafile.outputs;
  const entry = Object.keys(outputs).find((o) => outputs[o].entryPoint);
  const seen = new Set();
  const walk = (name) => {
    if (seen.has(name)) return;
    seen.add(name);
    for (const imp of outputs[name]?.imports ?? []) if (imp.kind === "import-statement") walk(imp.path);
  };
  walk(entry);
  return [...seen];
}

function copyStatic() {
  mkdirSync(assets, { recursive: true });
  // pdf.js loads its worker from next to the chunk that asks for it (see extract/pdf.ts).
  cpSync(join(here, "node_modules/pdfjs-dist/build/pdf.worker.min.mjs"), join(assets, "pdf.worker.min.mjs"));
  writeFileSync(join(assets, "app.css"), paletteCss() + readFileSync(join(here, "src/ui/styles.css"), "utf8"));
  const pub = join(here, "public");
  if (existsSync(pub)) for (const name of readdirSync(pub)) cpSync(join(pub, name), join(dist, name), { recursive: true });
  cpSync(join(brand, "favicon.svg"), join(dist, "favicon.svg"));
  cpSync(join(brand, "favicon.ico"), join(dist, "favicon.ico"));
  cpSync(join(brand, "fourfold-180.png"), join(dist, "apple-touch-icon.png"));
  writeFileSync(join(dist, "index.html"), indexHtml());
}

const options = {
  entryPoints: [join(here, "src/ui/main.ts")],
  outdir: assets,
  bundle: true,
  format: "esm",
  splitting: true,
  minify: true,
  sourcemap: false,
  target: "es2022",
  platform: "browser",
  legalComments: "none",
  entryNames: "[name]",
  chunkNames: "[name]-[hash]",
  metafile: true,
  logLevel: "warning",
};

const watch = process.argv.includes("--watch");
rmSync(dist, { recursive: true, force: true });
mkdirSync(assets, { recursive: true });

if (watch) {
  const ctx = await context({ ...options, plugins: [{ name: "static", setup: (b) => b.onEnd(() => copyStatic()) }] });
  await ctx.watch();
  console.log("watching src for changes; run `wrangler dev --local --port 8787` in another terminal");
} else {
  const result = await build(options);
  copyStatic();
  const initial = new Set(initialFiles(result.metafile).map((p) => resolve(here, p)));
  let initialGz = 0;
  for (const name of readdirSync(assets).sort()) {
    const file = join(assets, name);
    if (!name.endsWith(".js") && !name.endsWith(".mjs")) continue;
    const size = gz(file);
    const isInitial = initial.has(file);
    if (isInitial) initialGz += size;
    console.log(`${isInitial ? "initial" : "lazy   "} ${name.padEnd(36)} ${kb(size)} gzip`);
  }
  console.log(`initial JavaScript: ${kb(initialGz)} gzip`);
}
