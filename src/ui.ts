import {
  type Project,
  type Material,
  type Part,
  measure,
  measurementChars,
  money,
  presets,
  finishes,
  parts,
  letter,
  openings,
} from "./model.ts"
import { type Plan, type Sheet } from "./nest.ts"
import { type Camera, esc, sheetSVG } from "./svg.ts"
import {
  partTable,
  placementTable,
  cutTable,
  stockName,
  swatch,
  dim,
  percent,
  sheetWaste,
  assumptionText,
  estimateText,
  orderText,
  warning,
} from "./reports.ts"
import { icon, logo, type Icon } from "./icons.ts"

export type Page = "model" | "list" | "sheets"
export interface UI {
  project: Project
  plan: Plan
  page: Page
  stock: boolean
  camera: Camera
  bay: number
  selected: string
  sheet: number
  step: number
  piece: string
  showParts: boolean
  saved: boolean
}
export const btn = (key: string, title: string, svg: Icon, text = "", extra = "") =>
  `<button type="button" data-action="${key}" aria-label="${title}" title="${title}" ${extra}>${icon(svg)}${text}</button>`
const selected = (b: boolean) => `aria-pressed="${b}"`
// One extra character lets validation reject a truncated paste rather than accepting its prefix.
const field = (key: string, label: string, value: string, suffix = "", max = measurementChars + 1) =>
  `<label class="field"><span>${label}</span><span class="input"><input data-field="${key}" aria-label="${label}" ${key.endsWith("name") ? "" : 'inputmode="decimal"'} maxlength="${max}" value="${esc(value)}" autocomplete="off">${suffix ? `<small>${suffix}</small>` : ""}</span></label>`
function stepper(label: string, key: string, value: number, lo: number, hi: number) {
  return `<div class="row">${label}<div class="stepper">${btn(key + "-", "Decrease " + label, "minus", "", value <= lo ? "disabled" : "")}
    <output aria-label="${label}">${value}</output>${btn(key + "+", "Increase " + label, "plus", "", value >= hi ? "disabled" : "")}</div></div>`
}
const toggle = (key: string, label: string, on: boolean) =>
  `<button class="toggle row" role="switch" aria-checked="${on}" data-action="${key}">${label}<span></span></button>`
function baysUI(p: Project, i: number) {
  const b = p.bays[i],
    m = (n: number) => measure(n, p.unit)
  const preview = p.bays
    .map(
      (
        v,
        j,
      ) => `<button data-action="bay${j}" aria-label="Bay ${letter(j)}" ${selected(j === i)} style="flex:${v.width}"><strong>${letter(j)}</strong>
    ${v.shelves.map((n) => `<i style="bottom:${(100 * (n + p.case.thickness)) / p.height}%"></i>`).join("")}</button>`,
    )
    .join("")
  return `<section><h2>Interior ${btn("even-bays", "Equal widths for all bays", "cabinet", "Equal widths", `class="mini" ${p.bays.length === 1 ? "disabled" : ""}`)}</h2>
    ${stepper("Dividers", "div", p.bays.length - 1, 0, 5)}
    <div class="bay-map">${preview}</div>
    <div class="row">${field("bay", "Bay " + letter(i) + " width", m(b.width), p.unit)}${stepper("Shelves", "shelf", b.shelves.length, 0, 10)}</div>
    ${
      b.shelves.length
        ? `<div class="row subhead">Shelf positions<button class="mini" data-action="even-shelves">Space evenly</button></div>
    <div class="positions">${b.shelves.map((n, j) => field("pos" + j, letter(i) + (j + 1), m(n), p.unit)).join("")}</div>
    <p class="hint">To each underside from the inside base, bottom first.</p>`
        : ""
    }
    <p class="hint"><b>Clear heights · ${p.unit}</b><br>${openings(p, b).map(m).join(" / ")}</p>
    ${p.bays.length > 1 ? `<button class="outline full" data-action="copy">Copy shelves to all bays</button>` : ""}
    <p class="hint">Changing divider count evens the bays and adds or removes bays on the right. Width edits shift the next bay, or the previous one at the end.</p></section>`
}
function stockUI(p: Project, group: Material) {
  const s = p[group],
    m = (n: number) => measure(n, p.unit)
  return `<section><h2>${group === "case" ? "Case panels" : "Overlay back"}${swatch(p, group)}</h2>
    <div class="pair">${field(group + ".name", "Stock name", s.name, "", 32)}
    ${field(group + ".thickness", "Thickness", m(s.thickness), p.unit)}</div>
    <label class="field"><span>Preview finish</span><select data-field="${group}.finish" aria-label="${group} finish">${finishes.map((v) => `<option ${s.finish === v ? "selected" : ""}>${v}</option>`).join("")}</select></label>
    <div class="pair">${field(group + ".length", "Sheet length", m(s.length), p.unit)}
    ${field(group + ".width", "Sheet width", m(s.width), p.unit)}</div>
    ${field(group + ".cents", "Price per sheet", (s.cents / 100).toFixed(2), "USD", 16)}
    ${toggle(group + ".grain", "Grain along length", s.grain)}</section>`
}
function inspector({ project: p, stock, bay }: UI) {
  const m = (n: number) => measure(n, p.unit)
  return `<aside class="inspector" aria-label="Cabinet editor">
    <div class="tabs"><button data-action="design" ${selected(!stock)}>${icon("design")}Design</button>
    <button data-action="stock" ${selected(stock)}>${icon("layers")}Stock</button></div>
    <div class="controls">
    <section><div class="row section-title"><h2>${stock ? "Sheet settings" : "Dimensions"}</h2><div class="units">
    <button data-action="mm" ${selected(p.unit === "mm")}>mm</button><button data-action="in" ${selected(p.unit === "in")}>in</button></div></div>
    ${
      stock
        ? `<div class="pair">${field("kerf", "Saw kerf", m(p.kerf), p.unit)}${field("trim", "Edge trim", m(p.trim), p.unit)}</div>
      ${toggle("rotate", "Rotate grain-free parts", p.rotate)}
      <p class="hint">Trim per edge includes kerf. Locked grain always follows sheet length. Preview finish is visual only.</p></section>
      ${stockUI(p, "case")}${p.backed ? stockUI(p, "back") : ""}`
        : `<div class="triple ${p.unit === "in" ? "inches" : ""}">${field("width", "Width", m(p.width))}${field("height", "Height", m(p.height))}${field("depth", "Depth", m(p.depth))}</div>
      ${stepper("Modules", "qty", p.quantity, 1, 12)}
      ${toggle("backed", "Overlay back", p.backed)}
      <button class="material-summary" data-action="stock">${swatch(p, "case")}<span>${esc(p.case.name)} · ${m(p.case.thickness)} ${p.unit}</span>${icon("right", 15)}</button></section>
      ${baysUI(p, bay)}`
    }
    <button class="quiet full assumptions" data-action="help">${icon("help", 16)} Model assumptions</button></div>
    </aside>`
}
function rail(u: UI) {
  const { project: p, selected: id } = u,
    items = parts(p)
  function group(label: string, list: Part[]) {
    if (!list.length) return ""
    return `<section><h3>${label}<span>${list.length}</span></h3>${list
      .map(
        (a) => `
      <button data-id="${a.id}" ${selected(id === a.id)}><span class="part-id">${a.id}</span><span>${a.name}<small>${dim(p, a.length, a.width)}</small></span></button>`,
      )
      .join("")}</section>`
  }
  return `<aside class="parts" aria-label="Module parts"><h2>Parts <small>· ${p.unit}</small>${btn("parts", "Hide parts", "close")}</h2>
    <div class="parts-scroll">
    ${group(
      "Carcass",
      items.filter((a) => a.bay === undefined && a.material === "case"),
    )}
    ${group(
      "Shelves",
      items.filter((a) => a.bay !== undefined),
    )}
    ${group(
      "Backing",
      items.filter((a) => a.material === "back"),
    )}</div></aside>`
}
function assembly(u: UI) {
  const { camera: c, project: p, selected: id } = u,
    a = parts(p).find((v) => v.id === id)
  const onFront = !c.yaw && !c.pitch
  return `<div class="assembly ${u.showParts ? "with-parts" : ""}">
    <div class="stage">
      <div class="stage-head">
        <div class="segmented"><button data-action="perspective" ${selected(!onFront)}>3D</button><button data-action="front" ${selected(onFront)}>Front</button></div>
        <span class="muted unit-label">${p.unit}</span>
        <div class="push"></div>${btn("parts", u.showParts ? "Close parts list" : "Show parts list", "panel", "Parts", selected(u.showParts))}
      </div>
      <div class="viewport" tabindex="0" aria-label="Cabinet in ${p.unit}. Drag or use arrow keys to orbit. Shift and drag to pan. Home resets view."></div>
      <div class="stage-foot" aria-live="polite">${
        a
          ? `<div class="detail">
        <b class="part-id">${a.id}</b><div><b>${a.name} · ${esc(p[a.material].name)}</b>
        <small>${dim(p, a.length, a.width, p[a.material].thickness)} ${p.unit} · × ${p.quantity}</small></div>
        ${btn("locate", "Locate " + a.id + " on sheets", "sheets", "Sheet")}${btn("clear", "Clear selection", "close")}</div>`
          : `<span>${icon(onFront ? "cabinet" : "orbit", 18)}${c.explode ? "Exploded · select a panel" : onFront ? "Drag handles · clear width × height, or height" : "Drag to orbit · select a panel"}</span>`
      }
      </div>
      <div class="view-bar"><label>${icon("explode", 19)}Explode<input type="range" min="0" max="100" value="${c.explode}" aria-label="Explode assembly"><output>${c.explode}%</output></label>
        <div class="push"></div>
        ${btn("out", "Zoom out", "minus")}<span class="zoom">${Math.round(c.zoom * 100)}%</span>${btn("zoom", "Zoom in", "plus")}
        ${btn("reset", "Reset view", "fit")}</div>
    </div>${u.showParts ? rail(u) : ""}</div>`
}
function list(u: UI) {
  const { project: p, plan } = u
  return `<div class="report"><div class="report-title"><div><h1>Cut list</h1>
    <p>${p.quantity} module${p.quantity === 1 ? "" : "s"} · ${plan.count} pieces · ${p.unit} · → grain along length</p></div>
    ${btn("csv", "Download parts CSV", "save", "Parts CSV", 'class="outline"')}</div>
    ${warning(plan)}
    <div class="table-wrap">${partTable(p, plan, parts(p), u.selected)}</div>
    <h2>Sheet estimate</h2><div class="materials">${(["case", "back"] as const)
      .filter((m) => m === "case" || p.backed)
      .map((m) => {
        const count = plan.sheets.filter((s) => s.material === m).length
        return `<button data-action="stock">${swatch(p, m)}<span><b>${stockName(p, m)}</b>
        <small>${dim(p, p[m].length, p[m].width)} ${p.unit} · ${p[m].grain ? "Grain locked" : p.rotate ? "Rotation allowed" : "Rotation off"}</small></span>
        <strong>${count} × ${money(p[m].cents)}</strong></button>`
      })
      .join("")}</div><p>${estimateText}</p><h2>Dimension basis</h2>${assumptionText}</div>`
}
function sheet(u: UI, s: Sheet) {
  const { project: p, step, piece } = u
  const r = s.placements.find((v) => v.key === piece),
    cut = s.cuts[step]
  const note = cut
    ? `Step ${step + 1} · ${cut.target} · ${cut.axis} ${dim(p, cut.at)} · Region ${dim(p, cut.region.w, cut.region.h)}`
    : r
      ? `${r.key} · X ${dim(p, r.x)} / Y ${dim(p, r.y)} · ${dim(p, r.w, r.h)}${r.rotated ? " · 90°" : ""}`
      : "Select a part or sequence number"
  return `<div class="map"><div class="map-header"><h2>${swatch(p, s.material)} ${s.id} · ${stockName(p, s.material)}</h2><p>${sheetWaste(p, s)} waste · ${p[s.material].grain ? "Grain along X" : "Grain free"} · ${p.unit}</p></div>
    <div class="map-svg" tabindex="0" role="region" aria-label="Sheet diagram">${sheetSVG(p, s, piece, step)}</div>
    <div class="row readout"><span>${note}</span>
    ${r ? btn("to-selected", "View part in model", "model", "View") : ""}
    <div class="push"></div>${btn("prev", "Previous cut", "minus", "", step < 0 ? "disabled" : "")}
    <span>${step + 1} / ${s.cuts.length}</span>${btn("next", "Next cut", "plus", "", step >= s.cuts.length - 1 ? "disabled" : "")}</div></div>
    <p>Upper-left origin · X right · Y down · ID.copy · ↻ 90° · Trim ${dim(p, p.trim)} · Kerf ${dim(p, p.kerf)} ${p.unit}</p>
    <div class="tables"><section><h2>Placement · ${p.unit}</h2><div class="table-wrap">${placementTable(p, s, piece)}</div></section>
    <section><h2>Cut sequence · ${p.unit}</h2><div class="table-wrap">${cutTable(p, s.cuts, step)}</div></section></div>
    <p>${orderText}</p><p>${estimateText}</p>`
}
function sheets(u: UI) {
  const { plan, project: p } = u
  return `<div class="report"><div class="report-title"><div><h1>Sheet maps</h1>
    <p>Guillotine layouts · best of four trials per stock</p></div>
    ${btn("cuts", "Download cuts CSV", "save", "Cuts CSV", `class="outline" ${plan.sheets.length ? "" : "disabled"}`)}</div>
    ${warning(plan)}
    ${
      plan.sheets.length
        ? `<div class="sheet-list">${plan.sheets.map((s, i) => `<button data-to-sheet="${s.id}" ${selected(u.sheet === i)}>${swatch(p, s.material)}${s.id}</button>`).join("")}</div>
    ${sheet(u, plan.sheets[u.sheet])}`
        : `<button data-action="stock" class="outline">Edit sheet settings</button>`
    }</div>`
}
export function render(u: UI, undo: boolean, redo: boolean) {
  const { project: p, plan, page } = u
  const tab = (id: Page, label: string, n?: number) =>
    `<button data-page="${id}" ${selected(page === id)}>${icon(id, 18)}${label}${n !== undefined ? `<span>${n}</span>` : ""}</button>`
  return `<header class="top">
    <h1 class="brand">${logo}PanelRook</h1>
    <div class="project-title"><label><input data-field="title" value="${esc(p.title)}" maxlength="56" aria-label="Project name" style="width:${Math.min(29, Math.max(7, p.title.length * 0.86))}ch">${icon("edit", 13)}</label>
    <small>${u.saved ? icon("check", 13) + " Saved locally" : "Session only"}</small></div>
    <div class="history">${btn("undo", "Undo", "undo", "", undo ? "" : "disabled")}${btn("redo", "Redo", "redo", "", redo ? "" : "disabled")}</div>
    <div class="actions">${btn("presets", "Presets", "grid", "<span>Presets</span>")}${btn("open", "Open project JSON", "open", "<span>Open</span>")}${btn("save", "Save project JSON", "save", "<span>Save</span>")}
    ${btn("export", "Export plans", "export", "Export", 'class="primary"')}${btn("help", "Help and source", "help")}</div>
    </header>
    <main>${inspector(u)}
      <div class="workspace"><div class="nav">
        <nav aria-label="Workspace">${tab("model", "Assembly")}${tab("list", "Cut list", plan.count)}${tab("sheets", "Sheets", plan.sheets.length)}</nav>
        <div class="totals">${plan.missing.length ? `<button data-page="sheets" class="error-link">${icon("warning")} ${plan.missing.length} unplaced</button>` : `<span><b>${percent(plan.waste)}</b> waste</span><span><b>${money(plan.cost)}</b> stock</span>`}</div>
      </div>${page === "model" ? assembly(u) : page === "list" ? list(u) : sheets(u)}</div></main>`
}
export function popup(type: string, u: UI) {
  const item = (key: string, svg: Icon, label: string, note: string, disabled = false) =>
    `<button class="menu-item" data-action="${key}" ${disabled ? "disabled" : ""}>${icon(svg, 21)}<span><b>${label}</b><small>${note}</small></span>${icon("right", 16)}</button>`
  const title =
    type === "presets" ? "Start from a preset" : type === "export" ? "Export plans" : "About PanelRook"
  let content = ""
  if (type === "presets")
    content =
      presets
        .map((v, i) =>
          item(
            "preset" + i,
            "cabinet",
            v.title,
            v.w +
              " × " +
              v.h +
              " × " +
              v.d +
              " mm · " +
              v.shelves.length +
              (v.shelves.length === 1 ? " bay" : " bays"),
          ),
        )
        .join("") + "<p>Loads sample settings in your current units. Undo restores the previous project.</p>"
  else if (type === "export")
    content =
      warning(u.plan) +
      item("print", "print", "Print plans / Save PDF", "Dimensioned views, cut list, maps and sequences") +
      item("svg", "model", "Assembly SVG", "Current angle and explode setting, fitted to page") +
      item(
        "map",
        "sheets",
        "Sheet SVG",
        u.plan.sheets[u.sheet]
          ? u.plan.sheets[u.sheet].id + " · Current sheet, clean view"
          : "No placed parts",
        !u.plan.sheets.length,
      ) +
      item("csv", "list", "Parts CSV", "One row per copy with sheet coordinates") +
      item("cuts", "file", "Sequence CSV", "Ordered splits by sheet, including trim", !u.plan.sheets.length)
  else
    content = `<div class="help"><p>PanelRook 0.1.0 · Local cabinet designer</p>
    <h3>Working locally</h3><p>Edits save in this browser when storage is available. Save JSON for a portable backup. Opening a file or preset replaces the current design and can be undone. No uploads or external services.</p>
    <h3>Editing & views</h3><p>Press Enter or leave a field to apply. Escape cancels the current field. A change of desktop layout applies valid edits. Measurements accept up to 32 characters. Use decimal values or inch fractions like 12 3/4. Half-micrometre ties round up to the next 0.001 mm. Resizing scales clear openings proportionally. Front view handles change shelf and divider positions in steps of 1 mm or 1/16 inch. Use the bay and shelf fields for exact offsets. In the model use arrow keys to orbit, Shift + drag or Shift + arrows to pan, + / − to zoom, Home to reset and Esc to deselect. Use Parts to select by keyboard. Ctrl or ⌘ with Z, Shift + Z, S or O for undo, redo, save or open.</p>
    <h3>Geometry</h3>${assumptionText}
    <h3>Sheet maps</h3><p>Recalculating keeps the current sheet when available. If a cut changes, review the updated sequence and select it again.</p><p>${orderText}</p><p>Locked grain runs along the height of uprights, across the module for horizontal panels and the back. A remainder narrower than kerf is infeasible, even at an edge. Stock groups never mix.</p><p>${estimateText}</p>
    <a href="https://github.com/cobalt-otter/panelrook" target="_blank" rel="noopener noreferrer">${icon("code")} View source on GitHub</a></div>`
  return `<div class="dialog-head"><h2 id="dialogTitle">${title}</h2>${btn("dismiss", "Close dialog", "close")}</div>${content}`
}
