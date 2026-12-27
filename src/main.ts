import "./style.css"
import {
  type Project,
  type Finish,
  type Material,
  parseLength,
  parts,
  validate,
  preset,
  evenBays,
  evenShelves,
  resize,
  resizeBay,
  movePanel,
} from "./model.ts"
import { nest, type Sheet } from "./nest.ts"
import { home, modelSVG } from "./svg.ts"
import { partCSV, cutCSV, printHTML, drawingSVG } from "./reports.ts"
import { type UI, type Page, render, popup } from "./ui.ts"

const app = document.querySelector<HTMLElement>("#app")!
const dialog = document.querySelector<HTMLDialogElement>("#dialog")!
const notice = document.querySelector<HTMLElement>("#notice")!
const paper = document.querySelector<HTMLElement>("#paper")!
const open = document.querySelector<HTMLInputElement>("#open")!
const storageKey = "panelrook.project.v1"
const history: Project[] = [],
  future: Project[] = []
let noticeTimer = 0
function notify(message: string, error = false) {
  clearTimeout(noticeTimer)
  notice.textContent = message
  notice.className = error ? "visible error" : "visible"
  noticeTimer = window.setTimeout(() => (notice.className = ""), error ? 6200 : 2700)
}
function load() {
  try {
    const raw = localStorage.getItem(storageKey)
    if (raw !== null) return validate(JSON.parse(raw))
  } catch {
    notify("Local project unavailable. Opening a sample in memory.", true)
  }
  return preset()
}
function save(p: Project) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(p))
    return true
  } catch {
    return false
  }
}
const initial = load()
const wide = matchMedia("(min-width: 1160px)")
const ui: UI = {
  project: initial,
  plan: nest(initial),
  page: "model",
  stock: false,
  camera: home(),
  bay: 0,
  selected: "",
  sheet: 0,
  step: -1,
  piece: "",
  showParts: wide.matches,
  saved: false,
}
try {
  ui.saved =
    !!localStorage.getItem(storageKey) && JSON.stringify(initial) === localStorage.getItem(storageKey)
} catch {
  /* Storage disabled */
}

const viewport = () => app.querySelector<HTMLElement>(".viewport")
let pendingFrame = 0
function draw() {
  cancelAnimationFrame(pendingFrame)
  const el = viewport()
  if (!el || !el.clientWidth || !el.clientHeight) return
  el.innerHTML = modelSVG(
    drag?.preview ?? ui.project,
    ui.camera,
    drag?.grip?.id ?? ui.selected,
    el.clientWidth,
    el.clientHeight,
    "m",
    true,
  )
  const out = app.querySelector(".view-bar output")
  if (out) out.textContent = ui.camera.explode + "%"
  const zoom = app.querySelector(".zoom")
  if (zoom) zoom.textContent = Math.round(ui.camera.zoom * 100) + "%"
}
function queueDraw() {
  cancelAnimationFrame(pendingFrame)
  pendingFrame = requestAnimationFrame(draw)
}
const observer = new ResizeObserver(queueDraw)
const idAttrs = [
  "data-field",
  "data-action",
  "data-page",
  "data-id",
  "data-piece",
  "data-step",
  "data-to-sheet",
  "data-to-model",
]
// A blur can recalculate the plan before a pointer click reaches its row.
// Retain the sheet behind the displayed controls until the next render.
let displayedSheet: Sheet | undefined
let displayedStep = -1
function sameCut(before: Sheet | undefined, after: Sheet | undefined, index: number) {
  const a = before?.cuts[index],
    b = after?.cuts[index]
  return (
    !!a &&
    !!b &&
    before?.id === after?.id &&
    a.target === b.target &&
    a.axis === b.axis &&
    a.at === b.at &&
    a.region.x === b.region.x &&
    a.region.y === b.region.y &&
    a.region.w === b.region.w &&
    a.region.h === b.region.h
  )
}

function refresh() {
  // Resolve the focused edit before taking any UI snapshot. Replacing controls
  // can itself cause blur, which must never change the project mid-render.
  applyDraft()
  redrawPending = null
  const focus = document.activeElement
  const selection =
    focus instanceof HTMLInputElement && focus.selectionStart !== null && focus.selectionEnd !== null
      ? {
          start: focus.selectionStart,
          end: focus.selectionEnd,
          direction: focus.selectionDirection ?? "none",
          all: focus.selectionStart === 0 && focus.selectionEnd === focus.value.length,
        }
      : null
  const attr = focus && idAttrs.find((k) => focus.hasAttribute(k))
  const selector = focus?.classList.contains("viewport")
    ? ".viewport"
    : attr
      ? `[${attr}="${CSS.escape(focus!.getAttribute(attr)!)}"]`
      : null
  const scrollers = [".controls", ".parts-scroll", ".report", ".sheet-list", ".table-wrap"]
  const scroll = scrollers.flatMap((s) =>
    Array.from(app.querySelectorAll(s)).map((node, i) => ({
      s,
      i,
      top: node.scrollTop,
      left: node.scrollLeft,
    })),
  )
  observer.disconnect()
  app.innerHTML = render(ui, !!history.length, !!future.length)
  for (const { s, i, top, left } of scroll) app.querySelectorAll(s)[i]?.scrollTo(left, top)
  const current = ui.plan.sheets[ui.sheet]
  const staleFocus =
    attr === "data-step" && !sameCut(displayedSheet, current, Number(focus?.getAttribute(attr)))
  if (selector && !staleFocus) {
    const next = app.querySelector<HTMLElement>(selector)
    next?.focus({ preventScroll: true })
    if (selection && next instanceof HTMLInputElement && next.selectionStart !== null) {
      const end = selection.all ? next.value.length : selection.end
      next.setSelectionRange(selection.start, end, selection.direction)
    }
  }
  displayedSheet = current
  displayedStep = ui.step
  const el = viewport()
  if (el) {
    observer.observe(el)
    draw()
  }
}
function replace(p: Project, reset = false) {
  const previous = reset ? undefined : ui.plan.sheets[ui.sheet]
  ui.project = p
  ui.plan = nest(p)
  ui.saved = save(p)
  ui.bay = reset ? 0 : Math.min(ui.bay, p.bays.length - 1)
  const index = ui.plan.sheets.findIndex((s) => s.id === previous?.id)
  ui.sheet = Math.max(0, index)
  const retained = ui.plan.sheets[index]
  if (!sameCut(previous, retained, ui.step)) ui.step = -1
  if (!retained?.placements.some((r) => r.key === ui.piece)) ui.piece = ""
  if (reset || (ui.selected && !parts(p).some((a) => a.id === ui.selected))) ui.selected = ""
  if (reset) {
    ui.camera = home()
    ui.page = "model"
    ui.stock = false
  }
}
function commit(edit: (next: Project) => void, reset = false) {
  try {
    const next = structuredClone(ui.project)
    edit(next)
    validate(next)
    if (JSON.stringify(next) === JSON.stringify(ui.project)) return true
    history.push(ui.project)
    if (history.length > 80) history.shift()
    future.length = 0
    replace(next, reset)
    if (redrawPending !== "rejected") notice.className = ""
    return true
  } catch (e) {
    notify((e as Error).message, true)
    return false
  }
}
function change(p: Project, key: string, text: string) {
  const length = () => parseLength(text, p.unit)
  if (key === "title") p.title = text.trim()
  else if (key === "width" || key === "height") resize(p, key, length())
  else if (key === "kerf" || key === "trim" || key === "depth") p[key] = length()
  else if (key === "bay") resizeBay(p, ui.bay, length())
  else if (key.startsWith("pos")) p.bays[ui.bay].shelves[+key.slice(3)] = length()
  else {
    const [group, k] = key.split(".")
    const st = p[group as Material]
    if (k === "name") st.name = text.trim()
    if (k === "finish") st.finish = text as Finish
    if (k === "thickness" && group === "case") resize(p, "thickness", length())
    else if (k === "thickness" || k === "length" || k === "width") st[k] = length()
    if (k === "cents") {
      if (!/^\d+(\.\d{1,2})?$/.test(text)) throw Error("Enter a price with up to two decimal places.")
      st.cents = Math.round(Number(text) * 100)
    }
  }
}
// Text drafts belong to their original field until committed or cancelled.
// Commit synchronously, but let pointer clicks and native Tab focus movement
// reach their original targets before redrawing the controls.
let draft: HTMLInputElement | undefined
let pointerDown = false
let redrawPending: "applied" | "rejected" | null = null
function setDraft(input?: HTMLInputElement) {
  draft = input
  // The very first edit must also be undoable by clicking the toolbar.
  const undo = app.querySelector<HTMLButtonElement>('[data-action="undo"]')!
  const redo = app.querySelector<HTMLButtonElement>('[data-action="redo"]')!
  undo.disabled = !draft && !history.length
  redo.disabled = !!draft || !future.length
}
function applyDraft() {
  if (!draft) return
  const input = draft
  draft = undefined
  redrawPending = commit((p) => change(p, input.dataset.field!, input.value)) ? "applied" : "rejected"
}
function flushRedraw() {
  if (redrawPending && !draft && !pointerDown) refresh()
}
document.addEventListener("pointerdown", () => (pointerDown = !!draft), true)
function released() {
  pointerDown = false
  if (redrawPending) setTimeout(flushRedraw, 0)
}
document.addEventListener("pointerup", released, true)
document.addEventListener("pointercancel", released, true)
window.addEventListener("blur", released)
app.addEventListener("focusout", (e) => {
  if (e.target !== draft) return
  applyDraft()
  if (e.relatedTarget) setTimeout(flushRedraw, 0)
  else flushRedraw()
})
app.addEventListener("change", (e) => {
  const el = e.target
  if (!(el instanceof HTMLSelectElement) || !el.dataset.field) return
  applyDraft()
  commit((p) => change(p, el.dataset.field!, el.value))
  refresh()
})
app.addEventListener("input", (e) => {
  const el = e.target
  if (!(el instanceof HTMLInputElement)) return
  if (el.dataset.field) setDraft(el.value !== el.defaultValue ? el : undefined)
  if (el.type !== "range") return
  ui.camera.explode = +el.value
  queueDraw()
})
open.onchange = async () => {
  const file = open.files?.[0]
  if (!file) return
  try {
    if (file.size > 100000) throw Error("Project exceeds 100 KB.")
    const p = validate(JSON.parse(await file.text()))
    applyDraft()
    commit((next) => Object.assign(next, p), true)
    refresh()
    notify("Project opened.")
  } catch (e) {
    notify(
      "Cannot open project. " + (e instanceof SyntaxError ? "Invalid JSON." : (e as Error).message),
      true,
    )
  }
  open.value = ""
}
function download(text: string, suffix: string, mime: string) {
  const a = document.createElement("a")
  a.href = URL.createObjectURL(new Blob([text], { type: mime + ";charset=utf-8" }))
  a.download =
    (ui.project.title.replace(/[^a-zA-Z0-9_-]+/g, "-").replace(/^-+|-+$/g, "") || "PanelRook") + suffix
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 20000)
}
function staleSelection() {
  ui.step = -1
  ui.piece = ""
  notify("The sheet layout changed. Select a part or step again on the updated plan.", true)
}
function chooseStep(index: number) {
  const current = ui.plan.sheets[ui.sheet]
  if (!sameCut(displayedSheet, current, index)) return staleSelection()
  ui.step = index
  ui.piece = ""
}
function showSheet(index: number, key = "") {
  const s = ui.plan.sheets[index]
  if (!s || (key && !s.placements.some((r) => r.key === key))) return staleSelection()
  ui.page = "sheets"
  ui.sheet = index
  ui.piece = key
  ui.step = -1
}
function select(id: string) {
  ui.page = "model"
  ui.selected = id
  const bay = /^([A-F])\d+$/.exec(id)
  if (bay) ui.bay = id.charCodeAt(0) - 65
  if (!wide.matches) ui.showParts = false
}
function zoom(factor: number) {
  ui.camera.zoom = Math.max(0.5, Math.min(4, ui.camera.zoom * factor))
}
function action(key: string) {
  const { project: p, plan, camera: c, bay: i } = ui
  const b = p.bays[i]
  const n = key.endsWith("+") ? 1 : -1
  if (["presets", "export", "help"].includes(key)) {
    dialog.innerHTML = popup(key, ui)
    dialog.showModal()
    dialog.scrollTop = 0
    return
  }
  if (dialog.open) dialog.close()
  switch (key) {
    case "dismiss":
      return
    case "open":
      open.click()
      return
    case "save":
      download(JSON.stringify(p, null, 2) + "\n", ".panelrook.json", "application/json")
      return
    case "csv":
      download(partCSV(p, plan), "-parts.csv", "text/csv")
      return
    case "cuts":
      download(cutCSV(p, plan), "-sequence.csv", "text/csv")
      return
    case "svg":
      download(drawingSVG(p, plan, c), "-assembly.svg", "image/svg+xml")
      return
    case "map":
      download(
        drawingSVG(p, plan, c, plan.sheets[ui.sheet]),
        "-" + plan.sheets[ui.sheet].id + ".svg",
        "image/svg+xml",
      )
      return
    case "print":
      window.print()
      return
    case "undo":
      if (history.length && redrawPending !== "rejected") {
        future.push(p)
        replace(history.pop()!)
      }
      break
    case "redo":
      if (future.length) {
        history.push(p)
        replace(future.pop()!)
      }
      break
    case "stock":
    case "design":
      ui.stock = key === "stock"
      break
    case "parts":
      ui.showParts = !ui.showParts
      break
    case "mm":
    case "in":
      commit((q) => (q.unit = key))
      break
    case "backed":
    case "rotate":
      commit((q) => (q[key] = !q[key]))
      break
    case "case.grain":
    case "back.grain":
      commit((q) => {
        const st = q[key.split(".")[0] as Material]
        st.grain = !st.grain
      })
      break
    case "qty+":
    case "qty-":
      commit((q) => (q.quantity += n))
      break
    case "div+":
    case "div-":
      commit((q) => evenBays(q, p.bays.length + n))
      break
    case "shelf+":
    case "shelf-":
      commit((q) => evenShelves(q, i, b.shelves.length + n))
      break
    case "even-bays":
      commit((q) => evenBays(q, p.bays.length))
      break
    case "even-shelves":
      commit((q) => evenShelves(q, i, b.shelves.length))
      break
    case "copy":
      commit((q) => q.bays.forEach((v) => (v.shelves = [...b.shelves])))
      break
    case "front":
      ui.camera = { ...home(), yaw: 0, pitch: 0 }
      break
    case "perspective":
    case "reset":
      ui.camera = home()
      break
    case "zoom":
      zoom(1.15)
      break
    case "out":
      zoom(1 / 1.15)
      break
    case "clear":
      ui.selected = ""
      break
    case "locate": {
      const index = plan.sheets.findIndex((s) => s.placements.some((r) => r.part.id === ui.selected))
      const match = plan.sheets[index]?.placements.find((r) => r.part.id === ui.selected)
      if (match) showSheet(index, match.key)
      else notify("This part has no placement. Check the stock settings.", true)
      break
    }
    case "prev":
    case "next":
      if (displayedStep !== ui.step) staleSelection()
      else if (key === "prev" && displayedStep === 0) ui.step = -1
      else chooseStep(displayedStep + (key === "next" ? 1 : -1))
      break
    case "to-selected":
      if (ui.piece) select(ui.piece.split(".")[0])
      else staleSelection()
      break
    default:
      if (key.startsWith("bay")) ui.bay = +key.slice(3)
      if (key.startsWith("preset"))
        commit((q) => Object.assign(q, preset(+key.slice(6)), { unit: p.unit }), true)
  }
  refresh()
  if (["stock", "design"].includes(key)) {
    app.querySelector(".controls")?.scrollTo(0, 0)
    if (matchMedia("(max-width: 780px)").matches) app.querySelector(".inspector")?.scrollIntoView()
  }
}
dialog.addEventListener("click", (e) => {
  const el = e.target as HTMLElement
  const key = el.closest<HTMLElement>("button")?.dataset.action
  if (key) action(key)
  if (el === dialog) {
    const box = dialog.getBoundingClientRect()
    if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom)
      dialog.close()
  }
})
app.addEventListener("click", (e) => {
  const el = (e.target as Element).closest<HTMLElement>("button,[data-id],[data-piece]")
  if (!el) return
  applyDraft()
  const d = el.dataset
  if (d.action) {
    action(d.action)
    flushRedraw()
    return
  }
  if (d.page) ui.page = d.page as Page
  else if (d.id) select(ui.selected === d.id ? "" : d.id)
  else if (d.toModel) select(d.toModel)
  else if (d.toSheet) {
    const index = ui.plan.sheets.findIndex((s) => s.id === d.toSheet)
    const key = ui.plan.sheets[index]?.placements.find((q) => q.part.id === d.find)?.key
    if (d.find && !key) staleSelection()
    else showSheet(index, key)
  } else if (d.piece) {
    if (displayedSheet?.id !== ui.plan.sheets[ui.sheet]?.id) staleSelection()
    else showSheet(ui.sheet, d.piece)
  } else if (d.step) chooseStep(+d.step)
  refresh()
  if (d.toSheet || d.page || d.toModel) app.querySelector(".report")?.scrollTo(0, 0)
  if (d.toSheet || d.page)
    app
      .querySelector('.sheet-list [aria-pressed="true"]')
      ?.scrollIntoView({ block: "nearest", inline: "nearest" })
  if (d.id) app.querySelector('.parts-scroll [aria-pressed="true"]')?.scrollIntoView({ block: "nearest" })
})
function orbit(x: number, y: number) {
  const c = ui.camera
  c.yaw = Math.max(-78, Math.min(78, c.yaw + x))
  c.pitch = Math.max(3, Math.min(60, c.pitch + y))
}
type Drag = {
  id: number
  x: number
  y: number
  moved: boolean
  grip?: { id: string; scale: number }
  preview?: Project
}
let drag: Drag | undefined
app.addEventListener("pointerdown", (e) => {
  const el = (e.target as Element).closest<HTMLElement>(".viewport")
  if (!el || e.button !== 0) return
  const handle = (e.target as Element).closest<SVGElement>(".grip")
  const grip = handle ? { id: handle.dataset.id!, scale: Number(handle.dataset.scale) } : undefined
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false, grip }
  if (grip) el.setPointerCapture(e.pointerId)
})
app.addEventListener("pointermove", (e) => {
  const el = viewport()
  if (!drag || !el || drag.id !== e.pointerId || !(e.buttons & 1)) return
  const x = e.clientX - drag.x,
    y = e.clientY - drag.y
  if (!drag.moved && Math.hypot(x, y) < 4) return
  el.setPointerCapture(e.pointerId)
  if (drag.grip) {
    const { id, scale } = drag.grip
    drag.moved = true
    drag.preview = movePanel(ui.project, id, (id.startsWith("V") ? x : -y) / scale)
    queueDraw()
    return
  }
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: true }
  const c = ui.camera
  if (e.shiftKey) c.pan = [c.pan[0] + x, c.pan[1] + y]
  else orbit(-x * 0.34, y * 0.3)
  queueDraw()
})
function endDrag(e: PointerEvent) {
  if (!drag || drag.id !== e.pointerId) return
  const { grip, preview, moved } = drag
  drag = undefined
  if (grip && e.type === "pointerup") {
    if (preview) commit((q) => Object.assign(q, preview))
    select(grip.id)
    if (grip.id.startsWith("V")) ui.bay = Number(grip.id.slice(1)) - 1
  }
  if (moved || grip) refresh()
}
app.addEventListener("pointerup", endDrag)
app.addEventListener("pointercancel", endDrag)
window.addEventListener("keydown", (e) => {
  const el = e.target as HTMLElement
  if (dialog.open || e.isComposing) return
  const key = e.key.toLowerCase()
  if ((e.ctrlKey || e.metaKey) && !e.altKey) {
    if (key === "s" || key === "o") {
      e.preventDefault()
      el.blur()
      action(key === "s" ? "save" : "open")
    }
    if (el.matches("input,select")) return
    if (key === "z" || key === "y") {
      e.preventDefault()
      action(key === "y" || e.shiftKey ? "redo" : "undo")
    }
    return
  }
  if (el instanceof HTMLInputElement && el.dataset.field) {
    if (key === "enter") el.blur()
    if (key === "escape") {
      e.preventDefault()
      setDraft()
      el.value = el.defaultValue
      flushRedraw()
    }
    return
  }
  if (key === "escape") {
    ui.selected = ""
    if (!wide.matches) ui.showParts = false
    refresh()
    return
  }
  if (!el.classList.contains("viewport")) return
  if (key.startsWith("arrow")) {
    e.preventDefault()
    const x = key === "arrowright" ? 1 : key === "arrowleft" ? -1 : 0
    const y = key === "arrowup" ? 1 : key === "arrowdown" ? -1 : 0
    if (e.shiftKey) {
      ui.camera.pan[0] += x * 24
      ui.camera.pan[1] -= y * 24
    } else orbit(5 * x, 5 * y)
    refresh()
  }
  if (key === "+" || key === "=") action("zoom")
  if (key === "-") action("out")
  if (key === "home") {
    e.preventDefault()
    action("reset")
  }
})
wide.addEventListener("change", () => {
  ui.showParts = wide.matches
  refresh()
})
window.addEventListener("beforeprint", () => {
  applyDraft()
  flushRedraw()
  paper.innerHTML = printHTML(ui.project, ui.plan)
})
window.addEventListener("afterprint", () => paper.replaceChildren())
refresh()
