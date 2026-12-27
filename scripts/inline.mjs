// Keep the Pages build and downloadable file identical. No runtime dependencies.
import { createHash } from "node:crypto"
import { readFile, writeFile, mkdir, rm } from "node:fs/promises"
let html = await readFile("dist/index.html", "utf8")
async function bundle(pattern, wrap) {
  const found = html.match(pattern)
  if (!found) throw Error("Unexpected Vite output: " + pattern)
  const content = await readFile("dist/" + found[1], "utf8")
  html = html.replace(pattern, () => wrap(content))
}
await bundle(
  /<link rel="stylesheet"[^>]+href="\.\/(assets\/[^"]+\.css)"[^>]*>/,
  (css) => "<style>" + css + "</style>",
)
await bundle(
  /<script type="module"[^>]+src="\.\/(assets\/[^"]+\.js)"[^>]*><\/script>/,
  (js) => '<script type="module">' + js.replaceAll(/<\/script/gi, "<\\/script") + "</script>",
)
if (/["']\.\/assets\//.test(html)) throw Error("External build asset found")
const scripts = [...html.matchAll(/<script type="module">([\s\S]*?)<\/script>/g)]
if (scripts.length !== 1) throw Error("Expected a single script")
const digest = createHash("sha256").update(scripts[0][1]).digest("base64")
html = html.replace(
  "<head>",
  `<head>
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; script-src 'sha256-${digest}'; style-src 'unsafe-inline'; connect-src 'none'; base-uri 'none'; form-action 'none'">`,
)
const license = await readFile("LICENSE", "utf8")
html = html.replace("</head>", () => "<!--\n" + license + "-->\n</head>")
await writeFile("dist/index.html", html)
await rm("dist/assets", { recursive: true })
await mkdir("artifacts", { recursive: true })
await writeFile("artifacts/PanelRook-0.1.0.html", html)
