import {
  type Project,
  type Material,
  type Part,
  measure,
  money,
  letter,
  openings,
  parts,
  caseDepth,
} from "./model.ts"
import { type Plan, type Sheet, type Cut, fill } from "./nest.ts"
import { type Camera, esc, modelSVG, sheetSVG, home, colors } from "./svg.ts"

export const stockName = (p: Project, m: Material) =>
  (m === "case" ? "Case" : "Back") + " · " + esc(p[m].name)
export const dim = (p: Project, ...values: number[]) => values.map((n) => measure(n, p.unit)).join(" × ")
export const swatch = (p: Project, m: Material) => {
  const [a, b] = colors[p[m].finish]
  return `<span class="swatch" style="--a:${a};--b:${b}"></span>`
}
export const percent = (n: number | null) => (n === null ? "—" : (100 * n).toFixed(1) + "%")
export const sheetWaste = (p: Project, s: Sheet) =>
  percent(1 - fill(s) / (p[s.material].length * p[s.material].width))
export function warning(plan: Plan) {
  if (!plan.missing.length) return ""
  const ids = [...new Set(plan.missing.map((r) => r.part.id))]
  return `<div class="warning" role="alert"><strong>Incomplete plan · ${plan.missing.length} unplaced</strong> &nbsp; ${ids.join(", ")}. Check grain, usable size and full kerf clearance. Totals cover placed parts only.</div>`
}
const csv = (rows: (string | number)[][]) =>
  "\ufeff" +
  rows.map((row) => row.map((v) => '"' + String(v).replaceAll('"', '""') + '"').join(",")).join("\r\n") +
  "\r\n"
export function partCSV(p: Project, plan: Plan) {
  const rows: (string | number)[][] = [
    [
      "Part",
      "Copy",
      "ID",
      "Name",
      "Group",
      "Stock",
      "Units",
      "Length",
      "Width",
      "Thickness",
      "Grain along length",
      "Sheet",
      "X",
      "Y",
      "Rotated 90",
      "Placed width X",
      "Placed height Y",
    ],
  ]
  const fmt = (n: number) => measure(n, p.unit)
  const info = (a: Part, copy: number, key: string) => [
    a.id,
    copy,
    key,
    a.name,
    a.material,
    p[a.material].name,
    p.unit,
    fmt(a.length),
    fmt(a.width),
    fmt(p[a.material].thickness),
    p[a.material].grain ? "yes" : "no",
  ]
  for (const s of plan.sheets)
    for (const r of s.placements)
      rows.push([
        ...info(r.part, r.copy, r.key),
        s.id,
        fmt(r.x),
        fmt(r.y),
        r.rotated ? "yes" : "no",
        fmt(r.w),
        fmt(r.h),
      ])
  for (const r of plan.missing) rows.push([...info(r.part, r.copy, r.key), "UNPLACED", "", "", "", "", ""])
  return csv(rows)
}
export function cutCSV(p: Project, plan: Plan) {
  const rows: (string | number)[][] = [
    [
      "Plan",
      "Sheet",
      "Stock",
      "Units",
      "Sheet X",
      "Sheet Y",
      "Kerf",
      "Trim",
      "Step",
      "Target",
      "Axis",
      "At (kerf start)",
      "Region X",
      "Region Y",
      "Region width",
      "Region height",
    ],
  ]
  const fmt = (n: number) => measure(n, p.unit)
  for (const s of plan.sheets) {
    const stock = p[s.material]
    const common = [
      plan.missing.length ? "INCOMPLETE" : "Complete",
      s.id,
      stock.name,
      p.unit,
      fmt(stock.length),
      fmt(stock.width),
      fmt(p.kerf),
      fmt(p.trim),
    ]
    if (!s.cuts.length) rows.push([...common, 0, "Whole sheet", "", "", "", "", "", ""])
    s.cuts.forEach(({ axis, at, region: r, target }, i) =>
      rows.push([...common, i + 1, target, axis, fmt(at), fmt(r.x), fmt(r.y), fmt(r.w), fmt(r.h)]),
    )
  }
  return csv(rows)
}
export const assumptionText = `<p>Full-height sides surround the top and bottom. Dividers sit between them. Shelves fill their bay. All case panels share one thickness and sit flush at the front. The optional full overlay back is included in the outer depth.</p>
<p>Nominal rectangular blanks only. No joints, gaps, edging, fasteners, tolerances, loads, anchoring, stability or installation allowances are modeled. Verify dimensions, material and suitability independently.</p>`
export const orderText = `Origin is the upper-left corner of the original sheet. X goes right, Y down. Each step splits its listed rectangle across its full span. “At” is the absolute start of the kerf band, extending toward increasing coordinates. Edge trim includes kerf. A whole sheet may need zero splits.`
export const estimateText = `Four deterministic guillotine layouts compete per material. Fewest sheets wins, then fewest cuts. No global optimum is claimed. Waste includes all unused area, trim and kerf. Cost is whole sheets in USD at your prices, excluding tax, labor and hardware.`
export function partTable(p: Project, plan: Plan, rows: Part[], selected = "", print = false) {
  return (
    `<table><thead><tr><th>Part</th><th>Stock</th><th>Length × width</th><th>Thick.</th><th>Qty</th><th>Sheet</th></tr></thead><tbody>` +
    rows
      .map((a) => {
        const name = `<b class="part-id">${a.id}</b>${a.name}`
        const loc = plan.sheets
          .filter((s) => s.placements.some((q) => q.part.id === a.id))
          .map((s) =>
            print
              ? s.id
              : `<button class="link" data-to-sheet="${s.id}" data-find="${a.id}">${s.id}</button>`,
          )
        return `<tr class="${a.id === selected ? "chosen" : ""}"><td>${print ? name : `<button class="link" data-to-model="${a.id}">${name}</button>`}</td>
      <td>${swatch(p, a.material)} ${print ? (a.material === "case" ? "Case" : "Back") : esc(p[a.material].name)}</td>
      <td>${dim(p, a.length, a.width)}${p[a.material].grain ? " →" : ""}</td><td>${dim(p, p[a.material].thickness)}</td>
      <td>${p.quantity}</td><td>${loc.join(" ") || "Unplaced"}</td></tr>`
      })
      .join("") +
    "</tbody></table>"
  )
}
export function placementTable(p: Project, s: Sheet, selected = "", interactive = true) {
  return (
    `<table><thead><tr><th>ID</th><th>X</th><th>Y</th><th>Size on sheet</th></tr></thead><tbody>` +
    s.placements
      .map(
        (r) =>
          `<tr class="${r.key === selected ? "chosen" : ""}"><td>${interactive ? `<button class="link" data-piece="${r.key}">${r.key}</button>` : r.key}${r.rotated ? " ↻" : ""}</td>
    <td>${dim(p, r.x)}</td><td>${dim(p, r.y)}</td><td>${dim(p, r.w, r.h)}</td></tr>`,
      )
      .join("") +
    "</tbody></table>"
  )
}
export function cutTable(p: Project, cuts: Cut[], step = -1, interactive = true, start = 0) {
  if (!cuts.length) return "<p>Whole sheet · no splits.</p>"
  return (
    `<table><thead><tr><th>#</th><th>Target</th><th>At</th><th>Origin</th><th>Region</th></tr></thead><tbody>` +
    cuts
      .map(
        ({ axis, at, target, region: r }, i) =>
          `<tr class="${step === i ? "chosen" : ""}"><td>${interactive ? `<button class="link" data-step="${i}">${i + 1}</button>` : i + start + 1}</td>
    <td>${target}</td><td>${axis} ${dim(p, at)}</td><td>${dim(p, r.x)}, ${dim(p, r.y)}</td><td>${dim(p, r.w, r.h)}</td></tr>`,
      )
      .join("") +
    "</tbody></table>"
  )
}
function chunks<T>(list: T[], count: number) {
  return Array.from({ length: Math.ceil(list.length / count) }, (_, i) =>
    list.slice(i * count, (i + 1) * count),
  )
}
export function printHTML(p: Project, plan: Plan) {
  const pages: { title: string; body: string }[] = []
  const add = (title: string, body: string) => pages.push({ title, body })
  const stats = `${dim(p, p.width, p.height, p.depth)} ${p.unit} · ${p.quantity} module${p.quantity === 1 ? "" : "s"} · ${plan.count} pieces · ${plan.sheets.length} sheet${plan.sheets.length === 1 ? "" : "s"} · ${percent(plan.waste)} waste · ${money(plan.cost)}`
  add(
    "Assembly",
    `<h2>${stats}</h2>${warning(plan)}${modelSVG(p, home(), "", 940, 590, "printA")}
    ${assumptionText}<p>${estimateText}</p>`,
  )
  const bays = p.bays
    .map(
      (b, i) => `<tr><td>${letter(i)}</td><td>${dim(p, b.width)}</td>
    <td>${b.shelves.map((n) => dim(p, n)).join(" / ") || "—"}</td><td>${openings(p, b)
      .map((n) => dim(p, n))
      .join(" / ")}</td></tr>`,
    )
    .join("")
  add(
    "Front elevation",
    `${modelSVG(p, { ...home(), yaw: 0, pitch: 0 }, "", 950, 510, "printF")}
    <p>Opening labels show clear width × height or just height where space is limited. Underside offsets start at the inside face of the bottom panel. Values run bottom to top. Case depth ${dim(p, caseDepth(p))} ${p.unit}.</p>
    <table class="bay-schedule"><thead><tr><th>Bay</th><th>Width</th><th>Shelf undersides</th><th>Clear heights</th></tr></thead><tbody>${bays}</tbody></table>`,
  )
  for (const rows of chunks(parts(p), p.quantity > 4 ? 12 : 15))
    add(
      "Cut list",
      `
    <p>→ Grain follows the first dimension. Each ID refers to one position per module. A suffix after the dot identifies a copy.</p>
    ${partTable(p, plan, rows, "", true)}
    ${(["case", "back"] as const)
      .filter((m) => m === "case" || p.backed)
      .map(
        (m) =>
          `<p>${stockName(p, m)} · ${dim(p, p[m].length, p[m].width, p[m].thickness)} · ${p[m].grain ? "Grain locked" : p.rotate ? "Rotation allowed" : "Rotation off"} · ${money(p[m].cents)} / sheet</p>`,
      )
      .join("")}`,
    )
  for (const s of plan.sheets) {
    const info = `${stockName(p, s.material)} · ${dim(p, p[s.material].length, p[s.material].width)} · ${sheetWaste(p, s)} waste · Trim ${dim(p, p.trim)} · Kerf ${dim(p, p.kerf)}`
    const batches = chunks(s.placements, 11)
    batches.forEach((rows, i) =>
      add(
        s.id + " / Placement",
        `<h2>${info}</h2>${i ? "" : sheetSVG(p, s, "", -1, "print")}
      <p>Upper-left origin · X right · Y down · ↻ rotated 90° · ${p[s.material].grain ? "Grain along X" : "No grain lock"}</p>
      ${placementTable(p, { ...s, placements: rows }, "", false)}`,
      ),
    )
    const steps = chunks(s.cuts, 22)
    if (!steps.length) steps.push([])
    steps.forEach((rows, i) =>
      add(
        s.id + " / Cut sequence",
        `<h2>${info}</h2><p>${orderText}</p>${cutTable(p, rows, -1, false, i * 22)}`,
      ),
    )
  }
  return pages
    .map(
      (
        { title, body },
        i,
      ) => `<section class="print-page"><header><strong>PanelRook &nbsp; / &nbsp; ${title}</strong> <span>${i + 1} / ${pages.length}</span></header>
    <h1>${esc(p.title)}</h1>${body}<footer>PanelRook v0.1.0 · ${p.unit} · Dimensions govern · Not to scale ${plan.missing.length ? "· INCOMPLETE — " + plan.missing.length + " unplaced" : ""}</footer></section>`,
    )
    .join("")
}

// A downloaded drawing retains its context outside the editor.
export function drawingSVG(p: Project, plan: Plan, camera: Camera, sheet?: Sheet) {
  const name = sheet
    ? "Sheet " + sheet.id
    : camera.explode
      ? "Exploded assembly"
      : camera.yaw || camera.pitch
        ? "Assembly"
        : "Front elevation"
  const stock = sheet && p[sheet.material]
  const info =
    sheet && stock
      ? stockName(p, sheet.material) +
        " · " +
        dim(p, stock.length, stock.width, stock.thickness) +
        " " +
        p.unit +
        " · Kerf " +
        dim(p, p.kerf) +
        " · Trim " +
        dim(p, p.trim) +
        " · " +
        (stock.grain ? "Grain along X" : "Grain free")
      : "W × H × D  " +
        dim(p, p.width, p.height, p.depth) +
        " " +
        p.unit +
        " · Case " +
        dim(p, p.case.thickness) +
        " " +
        p.unit +
        " · " +
        (p.backed ? "Overlay back " + dim(p, p.back.thickness) + " " + p.unit : "Open back")
  const diagram = sheet ? sheetSVG(p, sheet) : modelSVG(p, { ...camera, pan: [0, 0], zoom: 1 }, "", 1160, 820)
  const height = sheet ? 700 : 820
  const status = plan.missing.length
    ? "INCOMPLETE · " + plan.missing.length + " unplaced"
    : "PanelRook v0.1.0"
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 ${height + 166}" width="1200" height="${height + 166}" font-family="Arial, sans-serif" fill="#233731">
    <title>${esc(p.title)} · ${name}</title>
    <rect width="100%" height="100%" fill="#fffefa"/>
    <text x="32" y="41" font-weight="bold" font-size="${p.title.length > 36 ? 16 : 22}">${esc(p.title)}</text>
    <text x="1168" y="41" text-anchor="end" font-size="19" font-weight="bold">${name} / ${p.unit}</text>
    <text x="32" y="76" font-size="16">${info}</text>
    <path d="M32 95H1168M32 ${height + 108}H1168" stroke="#697971"/>
    <svg x="20" y="101" width="1160" height="${height}">${diagram}</svg>
    <text x="32" y="${height + 141}" font-size="15">Dimensions govern · Not to scale${sheet ? " · Origin upper left · X right / Y down · ↻ 90°" : ""}</text>
    <text x="1168" y="${height + 141}" text-anchor="end" font-size="15" font-weight="bold">${status}</text>
  </svg>`
}
