import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { readFile } from "node:fs/promises"
import { chromium } from "playwright"
import { checkEditing } from "./editing.mjs"
import AxeBuilder from "@axe-core/playwright"
import { validate, preset, measure, parts, evenBays, evenShelves } from "../src/model.ts"
import { nest } from "../src/nest.ts"
import { partCSV, cutCSV } from "../src/reports.ts"

const pageURL = "https://panelrook.invalid/panelrook/"
const artifact = new URL("../artifacts/PanelRook-0.1.0.html", import.meta.url)
const html = await readFile(new URL("../dist/index.html", import.meta.url), "utf8")
assert.equal(html, await readFile(artifact, "utf8"))
// A downloaded document must be independently usable and restrict script execution.
const blocks = Array.from(html.matchAll(/<script type="module">([\s\S]*?)<\/script>/g))
assert.equal(blocks.length, 1)
const digest = createHash("sha256").update(blocks[0][1]).digest("base64")
assert.ok(html.includes(`script-src 'sha256-${digest}'`))
assert.ok(html.slice(0, 1024).includes('charset="utf-8"'))
const browser = await chromium.launch()
const errors = [],
  requests = []
async function newPage(offline = false) {
  const context = await browser.newContext({
    viewport: { width: 1366, height: 824 },
    offline,
    serviceWorkers: "block",
  })
  await context.route("**/*", (r) => {
    if (!offline && r.request().url() === pageURL) return r.fulfill({ body: html, contentType: "text/html" })
    if (r.request().url() === artifact.href) return r.continue()
    requests.push(r.request().url())
    return r.abort()
  })
  const page = await context.newPage()
  page.setDefaultTimeout(4000)
  page.on("pageerror", (err) => errors.push(err.message))
  page.on("console", (e) => {
    if (e.type() === "error") errors.push(e.text())
  })
  page.on("websocket", (socket) => requests.push(socket.url()))
  await page.goto(offline ? artifact.href : pageURL)
  await page.locator(".viewport svg").waitFor()
  return page
}
try {
  await checkEditing(await newPage())
  const page = await newPage()
  const q = (s) => page.locator(s)
  const action = (k) => q(`button[data-action="${k}"]`).first().click()
  const tab = (k) => q(`nav [data-page="${k}"]`).click()
  const field = (k) => q(`[data-field="${k}"]`)
  const edit = async (k, v) => {
    await field(k).fill(String(v))
    await field(k).press("Enter")
  }
  const download = async (k) => {
    const wait = page.waitForEvent("download")
    if (k === "save") await action(k)
    else {
      await action("export")
      await q(`dialog [data-action="${k}"]`).click()
    }
    const dl = await wait
    assert.equal(await dl.failure(), null)
    return readFile(await dl.path(), "utf8")
  }
  const project = async () => validate(JSON.parse(await download("save")))
  const upload = async (data) => {
    const wait = page.waitForEvent("filechooser")
    await action("open")
    await (
      await wait
    ).setFiles({ name: "test.panelrook.json", mimeType: "application/json", buffer: Buffer.from(data) })
  }
  const scan = async () => {
    const { violations } = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze()
    assert.deepEqual(
      violations.map((v) => [v.id, v.nodes.map((n) => n.target)]),
      [],
    )
  }
  const noOverflow = async () => {
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
      "page overflows horizontally",
    )
  }
  assert.deepEqual(await project(), preset())
  assert.equal(await q(".solid[data-id]").count(), parts(preset()).length)
  await scan()
  await action("front")
  async function dragPart(id, dx, dy) {
    // ResizeObserver may replace the SVG after a view change. Hover waits
    // for a visible, stable target. Read its center in the same DOM turn.
    const grip = q('.grip[data-id="' + id + '"]')
    await grip.hover()
    const { cx, cy, hit } = await grip.evaluate((node) => {
      const box = node.getBoundingClientRect()
      const cx = box.x + box.width / 2
      const cy = box.y + box.height / 2
      return { cx, cy, hit: document.elementFromPoint(cx, cy)?.closest(".grip") === node }
    })
    assert.ok(hit, "Expected a draggable handle for " + id)
    await page.mouse.move(cx, cy)
    await page.mouse.down()
    await page.mouse.move(cx + dx, cy + dy, { steps: 5 })
    await page.mouse.up()
  }
  await dragPart("A1", 0, -20)
  assert.ok(+(await field("pos0").inputValue()) > 270)
  await action("undo")
  assert.deepEqual(await project(), preset())
  await dragPart("V1", 30, 0)
  assert.ok(+(await field("bay").inputValue()) > 390)
  await action("undo")
  assert.deepEqual(await project(), preset())
  await action("reset")
  console.log("✓ front-view shelf and divider dragging with one-step undo")
  await edit("title", "Workshop & <studio>")
  await field("width").fill("1480")
  await page.keyboard.press("Tab")
  await page.waitForFunction(() => document.activeElement.dataset.field === "height")
  assert.equal(await field("width").inputValue(), "1480")
  await action("undo")
  assert.equal(await field("width").inputValue(), "1440")
  await action("redo")
  assert.equal(await field("width").inputValue(), "1480")
  await action("div+")
  assert.equal(await q(".bay-map button").count(), 4)
  await action("bay3")
  await action("shelf+")
  await edit("pos0", 250)
  await edit("bay", 320)
  await edit("pos0", 0)
  assert.match(await q("#notice").textContent(), /10 mm/)
  assert.equal(await field("pos0").inputValue(), "250")
  await action("qty+")
  await action("in")
  await edit("depth", "14 3/4")
  await action("mm")
  assert.equal(await field("depth").inputValue(), "374.65")
  await action("stock")
  await edit("case.thickness", "19")
  await field("case.finish").selectOption("Pale ash")
  await edit("case.name", 'Test, "timber"')
  await edit("case.cents", "55.95")
  await edit("kerf", "3.5")
  await field("trim").fill("10")
  await action("case.grain")
  const current = await project()
  assert.equal(current.trim, 10000)
  assert.equal(current.quantity, 2)
  assert.equal(current.case.cents, 5595)
  assert.equal(current.case.grain, false)
  assert.equal(current.case.finish, "Pale ash")
  assert.equal(current.case.thickness, 19000)
  assert.equal(current.kerf, 3500)
  assert.equal(current.bays.length, 4)
  assert.equal(current.bays[3].shelves.length, 1)
  await page.reload()
  assert.deepEqual(await project(), current)
  assert.equal(await q("img").count(), 0)
  await upload('{"version":2}')
  await q("#notice.error").waitFor()
  assert.deepEqual(await project(), current)
  await action("presets")
  await action("preset1")
  assert.equal(await field("title").inputValue(), "Reading tower")
  await upload(JSON.stringify(current))
  await q("#notice").filter({ hasText: "Project opened" }).waitFor()
  assert.deepEqual(await project(), current)
  console.log("✓ edits, unit fractions, validation, undo/redo, presets, storage and JSON round-trip")

  await q(".viewport").focus()
  const initial = await q(".viewport").innerHTML()
  await page.keyboard.press("ArrowRight")
  assert.notEqual(await q(".viewport").innerHTML(), initial)
  await page.keyboard.press("Home")
  await action("front")
  assert.match(await q(".viewport").textContent(), /×/)
  await action("perspective")
  const range = q("input[type=range]")
  await range.press("End")
  await q(".view-bar output").filter({ hasText: "100%" }).waitFor()
  await action("reset")
  await q('.solid[data-id="T"]').click()
  assert.match(await q(".detail").innerText(), /Top/)
  await action("locate")
  assert.match(await q(".readout").innerText(), /T\.[12]/)
  await action("to-selected")
  await q('button[data-id="V1"]').press("Enter")
  assert.match(await q(".detail").innerText(), /Divider 1/)
  await tab("list")
  await scan()
  await q('[data-find="V1"]').first().click()
  assert.match(await q(".readout").innerText(), /V1\./)
  await action("next")
  assert.match(await q(".readout").innerText(), /Step 1/)
  await q('[data-step="2"]').click()
  assert.match(await q(".readout").innerText(), /Step 3/)
  await q(".table-wrap [data-piece]").first().click()
  await scan()
  const plan = nest(current)
  assert.equal(plan.missing.length, 0)
  assert.equal(await download("csv"), partCSV(current, plan))
  assert.equal(await download("cuts"), cutCSV(current, plan))
  for (const key of ["map", "svg"]) {
    const text = await download(key)
    assert.ok(
      await page.evaluate((svg) => {
        const doc = new DOMParser().parseFromString(svg, "image/svg+xml")
        return doc.documentElement.localName === "svg" && !doc.querySelector("parsererror, script, image")
      }, text),
    )
    assert.ok(!text.includes("<studio>"))
    assert.ok(text.includes("Dimensions govern") && text.includes(" / mm</text>"))
    assert.ok(text.includes("Workshop &amp; &lt;studio&gt;"))
  }
  console.log(
    "✓ accessible model, part and sheet selection, cut highlighting, exact CSV and valid SVG downloads",
  )

  await action("stock")
  await edit("case.length", "125")
  assert.match(await q(".warning").textContent(), /unplaced/)
  assert.match(await download("csv"), /UNPLACED/)
  await edit("back.length", "125")
  assert.equal(await q(".map").count(), 0)
  await action("export")
  assert.equal(await q('dialog [data-action="map"]').isDisabled(), true)
  await action("dismiss")
  await action("presets")
  await action("preset0")
  await action("help")
  assert.equal(await q("dialog a").getAttribute("href"), "https://github.com/cobalt-otter/panelrook")
  await page.keyboard.press("Escape")
  await action("export")
  await scan()
  await action("dismiss")
  await page.emulateMedia({ media: "print" })
  assert.equal(
    await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor),
    "rgb(255, 255, 255)",
  )
  await page.emulateMedia({ media: null })
  const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true })
  const count = (pdf.toString("latin1").match(/\/Type\s*\/Page\b/g) || []).length
  assert.equal(count, 3 + 2 * nest(preset()).sheets.length, "unexpected page spill")
  await page.evaluate(() => window.dispatchEvent(new Event("beforeprint")))
  assert.equal(await q(".print-page").count(), count)
  await page.evaluate(() => window.dispatchEvent(new Event("afterprint")))
  console.log(
    "✓ infeasible plans and real " +
      count +
      "-page Chromium PDF with dimensioned views and per-sheet schedules",
  )

  for (const width of [320, 390, 768, 820, 1024, 1280]) {
    await page.setViewportSize({ width, height: 800 })
    for (const key of ["model", "sheets", "list"]) {
      await tab(key)
      await noOverflow()
    }
    if (width === 390) {
      await tab("model")
      await action("parts")
      await q('button[data-id="L"]').click()
      await action("locate")
      await noOverflow()
      await action("design")
      await edit("height", "875")
      assert.equal(await field("height").inputValue(), "875")
      await scan()
    }
  }
  const stress = preset()
  Object.assign(stress, { quantity: 3, unit: "in", height: 2222222, width: 2333333, title: "W".repeat(56) })
  Object.assign(stress.back, { length: 2469000, width: 2469000 })
  Object.assign(stress.case, { name: "W".repeat(32), grain: false })
  evenBays(stress, 6)
  for (let i = 0; i < 6; i++) evenShelves(stress, i, 10)
  await upload(JSON.stringify(stress))
  await q("#notice").filter({ hasText: "Project opened" }).waitFor()
  await page.evaluate(() => window.dispatchEvent(new Event("beforeprint")))
  const expectedPages = await q(".print-page").count()
  await page.evaluate(() => window.dispatchEvent(new Event("afterprint")))
  const big = await page.pdf({ preferCSSPageSize: true })
  assert.equal((big.toString("latin1").match(/\/Type\s*\/Page\b/g) || []).length, expectedPages)
  console.log("✓ 210-piece imperial print stress test with long names, " + expectedPages + " pages")
  const offline = await newPage(true)
  await offline.locator('[data-action="in"]').click()
  assert.equal(await offline.locator('[data-field="width"]').inputValue(), measure(preset().width, "in"))
  await offline.locator('[data-page="sheets"]').first().click()
  await offline.locator(".map-svg svg").waitFor()
  assert.deepEqual(requests, [])
  assert.deepEqual(errors, [])
  console.log(
    "✓ responsive 320–1280px, offline file and /panelrook/ with no outgoing requests or browser errors",
  )
} finally {
  await browser.close()
}
