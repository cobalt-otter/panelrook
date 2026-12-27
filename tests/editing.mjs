import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"

// These interactions run on the production document in a separate, empty browser context.
export async function checkEditing(page) {
  const q = (selector) => page.locator(selector)
  const action = (key) =>
    q('[data-action="' + key + '"]')
      .first()
      .click()
  const field = (key) => q('[data-field="' + key + '"]')
  const tab = (key) => q('nav [data-page="' + key + '"]').click()
  const fill = (k, s) => field(k).fill(s)
  const download = async (trigger) => {
    const waiting = page.waitForEvent("download")
    await trigger()
    return readFile(await (await waiting).path(), "utf8")
  }
  const storage = () => page.evaluate(() => JSON.parse(localStorage.getItem("panelrook.project.v1")))
  const resize = async (width) => {
    await page.setViewportSize({ width, height: 824 })
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    )
  }
  async function consistent(width, undo, redo, checkDownloads = false) {
    const top = width - 36
    const verify = async () => {
      assert.equal(await field("width").inputValue(), String(width))
      assert.equal(
        await q('[data-to-model="T"]').locator("xpath=../..").locator("td").nth(2).innerText(),
        top + " × 374 →",
      )
      assert.equal(await q('[data-action="undo"]').isEnabled(), undo)
      assert.equal(await q('[data-action="redo"]').isEnabled(), redo)
      assert.equal((await storage()).width, width * 1000)
    }
    await verify()
    if (checkDownloads) {
      const json = JSON.parse(await download(() => action("save")))
      assert.deepEqual(json, await storage())
      assert.equal(json.width, width * 1000)
      const csv = await download(() => action("csv"))
      const row = csv.split("\r\n").find((s) => s.startsWith('"T",'))
      assert.equal(row.split(",")[7], '"' + top + '"')
    }
    const printed = await page.evaluate(() => {
      window.dispatchEvent(new Event("beforeprint"))
      const text = [...document.querySelectorAll("#paper tr")].find((r) => r.textContent.includes("Top"))
        ?.cells[2].textContent
      window.dispatchEvent(new Event("afterprint"))
      return text
    })
    assert.equal(printed, top + " × 374 →")
    await verify()
  }
  // Tab into Height before the layout refresh. Typing must replace the
  // selected measurement, never prepend digits to the previous value.
  await fill("width", "1492")
  const oldHeight = await field("height").elementHandle()
  await page.keyboard.press("Tab")
  await page.waitForFunction((node) => !node.isConnected, oldHeight)
  await oldHeight.dispose()
  assert.equal(await page.evaluate(() => document.activeElement.dataset.field), "height")
  await page.keyboard.type("900")
  assert.equal(await field("height").inputValue(), "900")
  await page.keyboard.press("Enter")
  assert.equal((await storage()).height, 900000)
  await action("undo")
  await action("undo")
  // Seed storage and clear history so a hidden Escape commit cannot go undetected.
  await fill("width", "1450")
  await action("undo")
  assert.equal(await field("width").inputValue(), "1440")
  assert.equal((await storage()).width, 1440000)
  assert.equal(await q('[data-action="redo"]').isEnabled(), true)
  await page.reload()
  await tab("list")
  await fill("width", "1500")
  await page.keyboard.press("Escape")
  await consistent(1440, false, false, true)
  await fill("width", "1500")
  await resize(1100)
  await consistent(1500, true, false, true)
  await action("undo")
  await consistent(1440, false, true)
  await fill("width", "1600")
  await page.keyboard.press("Escape")
  await consistent(1440, false, true)
  await action("redo")
  await fill("width", "99999")
  await resize(1366)
  await q("#notice.error").waitFor()
  await consistent(1500, true, false)
  await action("undo")
  await fill("width", "1450")
  await field("width").blur()
  await consistent(1450, true, false)
  await action("undo")
  await fill("width", "1500")
  const save = JSON.parse(await download(() => action("save")))
  assert.equal(save.width, 1500000)
  await consistent(1500, true, false)
  await fill("width", "1460")
  await action("export")
  const fromDialog = await download(() => q('dialog [data-action="csv"]').click())
  assert.match(fromDialog, /"1424","374"/)
  await consistent(1460, true, false)
  await fill("width", "1465")
  const shortcut = JSON.parse(await download(() => page.keyboard.press("Control+s")))
  assert.equal(shortcut.width, 1465000)
  await consistent(1465, true, false)
  await fill("width", "1470")
  const printWidth = await page.evaluate(() => {
    window.dispatchEvent(new Event("beforeprint"))
    const text = document.querySelector("#paper h2").textContent
    window.dispatchEvent(new Event("afterprint"))
    return text
  })
  assert.match(printWidth, /1470 × 880/)
  await consistent(1470, true, false)
  await fill("width", "1480")
  await action("undo")
  await consistent(1470, true, true)
  await action("redo")
  await consistent(1480, true, false)
  await fill("width", "1490")
  await action("in")
  assert.equal((await storage()).width, 1490000)
  await action("mm")
  await consistent(1490, true, false)
  await fill("title", "Cancelled name")
  await page.keyboard.press("Escape")
  await action("help")
  await page.keyboard.press("Escape")
  assert.equal(await field("title").inputValue(), "Studio sideboard")
  assert.equal((await storage()).title, "Studio sideboard")
  await fill("width", "10000")
  await action("in")
  await q("#notice.error").waitFor()
  assert.equal((await storage()).width, 1490000)
  await action("mm")
  await fill("width", "1400")
  const chooser = page.waitForEvent("filechooser")
  await action("open")
  await (
    await chooser
  ).setFiles({ name: "invalid.json", mimeType: "application/json", buffer: Buffer.from("{}") })
  await q("#notice.error").waitFor()
  await consistent(1400, true, false)
  await fill("width", "1460")
  await action("presets")
  await action("preset2")
  await action("undo")
  await tab("list")
  await consistent(1460, true, true)
  await fill("width", "0".repeat(28) + "14901") // first 32 characters form the valid but unintended 1490
  await page.keyboard.press("Enter")
  await q("#notice.error").waitFor()
  await consistent(1460, true, true)
  console.log(
    "✓ drafts agree across Escape, resize, blur, shortcuts, toolbar, history, JSON, local storage, CSV and print",
  )

  await action("presets")
  await action("preset0")
  await action("stock")
  await tab("sheets")
  const selected = () => q('.sheet-list button[aria-pressed="true"]').innerText()
  const note = () => q(".readout span").first().innerText()
  const clickStep = (i) => q('[data-step="' + (i - 1) + '"]').click()
  const go = (id) => q('.sheet-list [data-to-sheet="' + id + '"]').click()
  const clickPiece = (id) => q('.tables [data-piece="' + id + '"]').click()
  const checkClear = async (id) => {
    assert.equal(await selected(), id)
    assert.match(await note(), /Select a part/)
    assert.equal(await q(".tables .chosen").count(), 0)
    await q("#notice.error").waitFor()
  }
  await go("K1")
  await fill("kerf", "2")
  await clickStep(5)
  assert.equal(await selected(), "K1")
  assert.match(await note(), /Step 5 · BK\.1 · X 1448/)
  assert.equal((await storage()).kerf, 2000)
  await fill("case.width", "1200")
  await action("next")
  assert.equal(await selected(), "K1") // the case has grown from one to two sheets
  assert.match(await note(), /Step 6 · BK\.1 · Y 888/)
  await action("undo")
  assert.equal(await selected(), "K1")
  await fill("case.width", "1200")
  await clickPiece("BK.1")
  assert.equal(await selected(), "K1")
  assert.match(await note(), /^BK\.1 · X 8/)
  await fill("kerf", "3")
  await action("to-selected")
  assert.match(await q(".detail").innerText(), /Overlay back/)
  await fill("kerf", "3.2")
  await action("locate")
  assert.equal(await selected(), "K1")
  assert.match(await note(), /^BK\.1/)
  await fill("back.length", "1456") // exact length removes the X cut, Y replaces it
  await clickStep(5)
  await checkClear("K1")
  await action("undo")
  await clickStep(5)
  await fill("back.width", "896")
  await action("next") // the step that was about to be selected no longer exists
  await checkClear("K1")
  await action("undo")
  await fill("trim", "0")
  await clickStep(6) // step no longer exists
  await checkClear("K1")
  await action("undo")
  await fill("back.length", "125") // entire clicked sheet disappears
  await clickStep(5)
  await checkClear("C1")
  await action("undo")
  await go("K1")
  await fill("case.width", "1525")
  await go("C2") // sheet-list button points to a vanished sheet
  await checkClear("K1")
  await go("C1")
  await fill("case.width", "1200")
  await clickPiece("A1.1") // moved to C2
  await checkClear("C1")
  await tab("list")
  await fill("case.width", "1525")
  await q('[data-to-sheet="C2"][data-find="A1"]').click()
  await q("#notice.error").waitFor()
  assert.equal(await q('[data-to-sheet="C1"][data-find="A1"]').count(), 1)
  console.log(
    "✓ sheet and row intent survives renumbering, stale steps and moved or vanished placements are rejected",
  )

  await action("design")
  await action("in")
  for (const value of ["1 69/400", "469/400", "1.1725"]) {
    await fill("bay", value)
    await page.keyboard.press("Enter")
    assert.equal((await storage()).bays[0].width, 29782)
  }
  await action("presets")
  await action("preset1")
  await action("mm")
  await fill("width", "128.0005")
  await action("stock")
  for (const [k, v] of [
    ["trim", "0"],
    ["back.width", "1820"],
    ["back.length", "128.001"],
  ]) {
    await fill(k, v)
    await page.keyboard.press("Enter")
  }
  await tab("sheets")
  await go("K1")
  assert.match(await q(".tables").innerText(), /Whole sheet/)
  await tab("list")
  const fit = await download(() => action("csv"))
  assert.match(fit, /"BK","1","BK\.1".*"128\.001".*"K1"/)
  console.log("✓ exact inch and metric entry reaches the saved project, placement and CSV")
  await page.context().close()
}
