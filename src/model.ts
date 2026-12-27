// All linear values are integer micrometres, independent of the display unit.
export type Unit = "mm" | "in"
export type Material = "case" | "back"
export const finishes = ["Honey oak", "Pale ash", "Walnut", "Sage", "Ink"] as const
export type Finish = (typeof finishes)[number]
export interface Stock {
  name: string
  finish: Finish
  thickness: number
  length: number
  width: number
  grain: boolean
  cents: number
}
export interface Bay {
  width: number
  shelves: number[] // underside above the bottom panel, ascending
}
export interface Project {
  format: "panelrook"
  version: 1
  title: string
  unit: Unit
  width: number
  height: number
  depth: number
  quantity: number
  bays: Bay[]
  case: Stock
  back: Stock
  backed: boolean
  rotate: boolean
  trim: number
  kerf: number
}
export interface Part {
  id: string
  name: string
  material: Material
  length: number // first dimension runs with grain
  width: number
  bay?: number
  x: number
  y: number
  z: number
  dx: number
  dy: number
  dz: number
}
export const mm = (n: number) => (Number.isInteger(n) ? n * 1000 : parseLength(String(n), "mm"))
export const scale = (unit: Unit) => (unit === "mm" ? 1000 : 25400)
export const measure = (n: number, unit: Unit) => String(+(n / scale(unit)).toFixed(unit === "mm" ? 3 : 5))
export const money = (cents: number) =>
  (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" })
export const measurementChars = 32
const maxLength = 6_000_000 // µm, the longest permitted sheet side
export function parseLength(raw: string, unit: Unit) {
  // Limit input before parsing. Round only once, after the exact unit conversion.
  if (raw.length > measurementChars)
    throw Error("Use at most " + measurementChars + " characters for a measurement.")
  const value = raw.trim()
  let numerator: bigint, denominator: bigint
  const fraction = unit === "in" && /^(?:(\d+)[ -])?(\d+)\/(\d+)$/.exec(value)
  if (fraction && BigInt(fraction[3]) > 0n) {
    denominator = BigInt(fraction[3])
    numerator = BigInt(fraction[1] ?? "0") * denominator + BigInt(fraction[2])
  } else if (/^(?:\d+\.?\d*|\.\d+)$/.test(value)) {
    const [whole, decimals = ""] = value.split(".")
    numerator = BigInt(whole + decimals)
    denominator = 10n ** BigInt(decimals.length)
  } else {
    throw Error(
      unit === "mm"
        ? "Enter a positive measurement in mm or zero."
        : "Enter decimal inches or a fraction such as 12 3/4.",
    )
  }
  const micrometres = (numerator * BigInt(scale(unit)) + denominator / 2n) / denominator
  if (micrometres > maxLength)
    throw Error("Measurements cannot exceed " + measure(maxLength, unit) + " " + unit + ".")
  return Number(micrometres)
}
export const insideHeight = (p: Project) => p.height - 2 * p.case.thickness
export const caseDepth = (p: Project) => p.depth - (p.backed ? p.back.thickness : 0)
export const freeWidth = (p: Project, n = p.bays.length) => p.width - (n + 1) * p.case.thickness
export function openings(p: Project, b: Bay) {
  return [...b.shelves, insideHeight(p)].map((top, i) => top - (i ? b.shelves[i - 1] + p.case.thickness : 0))
}
function apportion(total: number, weights: number[]) {
  const sum = weights.reduce((a, b) => a + b, 0)
  let used = 0,
    acc = 0
  return weights.map((weight) => {
    acc += weight
    const end = Math.round((total * acc) / sum)
    const portion = end - used
    used = end
    return portion
  })
}
function stack(p: Project, weights: number[]) {
  const t = p.case.thickness
  const gaps = apportion(insideHeight(p) - (weights.length - 1) * t, weights)
  let y = -t
  return gaps.slice(0, -1).map((gap) => (y += t + gap))
}
export function evenShelves(p: Project, index: number, count: number) {
  p.bays[index].shelves = stack(p, Array(count + 1).fill(1))
}
export function evenBays(p: Project, count: number) {
  const widths = apportion(freeWidth(p, count), Array(count).fill(1))
  p.bays = widths.map((width, i) => ({ width, shelves: [...(p.bays[i]?.shelves ?? [])] }))
}
export function resize(p: Project, key: "width" | "height" | "thickness", n: number) {
  const weights = p.bays.map((b) => openings(p, b))
  if (key === "thickness") p.case.thickness = n
  else p[key] = n
  const widths = apportion(
    freeWidth(p),
    p.bays.map((b) => b.width),
  )
  p.bays.forEach((b, i) => {
    if (key !== "height") b.width = widths[i]
    if (key !== "width") b.shelves = stack(p, weights[i])
  })
}
export function resizeBay(p: Project, i: number, width: number) {
  if (p.bays.length === 1) return resize(p, "width", width + 2 * p.case.thickness)
  const neighbor = p.bays[i + 1] ?? p.bays[i - 1]
  neighbor.width += p.bays[i].width - width
  p.bays[i].width = width
}

// Front-view edits use a copy until pointer release, so one drag is one undo.
export function movePanel(p: Project, id: string, delta: number) {
  const next = structuredClone(p)
  const t = p.case.thickness
  const step = p.unit === "mm" ? 1000 : 25400 / 16
  const nearest = (n: number, lo: number, hi: number) =>
    Math.min(hi, Math.max(lo, Math.round(Math.round(n / step) * step)))
  if (id.startsWith("V")) {
    const i = Number(id.slice(1)) - 1
    const current = p.bays[i].width
    resizeBay(next, i, nearest(current + delta, mm(10), current + p.bays[i + 1].width - mm(10)))
  } else {
    const arr = next.bays[id.charCodeAt(0) - 65].shelves
    const j = Number(id.slice(1)) - 1
    const lower = (j ? arr[j - 1] + t : 0) + mm(10)
    const upper = (arr[j + 1] ?? insideHeight(p)) - t - mm(10)
    arr[j] = nearest(arr[j] + delta, lower, upper)
  }
  return validate(next)
}

export const presets = [
  {
    title: "Studio sideboard",
    w: 1440,
    h: 880,
    d: 380,
    shelves: [2, 1, 2],
    finish: "Honey oak",
    back: "Sage",
  },
  { title: "Reading tower", w: 760, h: 1820, d: 305, shelves: [5], finish: "Walnut", back: "Pale ash" },
  { title: "Record console", w: 1260, h: 488, d: 410, shelves: [0, 0, 1], finish: "Pale ash", back: "Ink" },
  { title: "Open grid", w: 1200, h: 1200, d: 340, shelves: [2, 2, 2], finish: "Honey oak", back: null },
] as const
export function preset(i = 0): Project {
  const v = presets[i]
  const p: Project = {
    format: "panelrook",
    version: 1,
    title: v.title,
    unit: "mm",
    width: mm(v.w),
    height: mm(v.h),
    depth: mm(v.d),
    quantity: 1,
    bays: [],
    case: {
      name: "Veneer ply",
      finish: v.finish,
      thickness: mm(18),
      length: mm(2440),
      width: mm(1220),
      grain: true,
      cents: 8200,
    },
    back: {
      name: "Backer",
      finish: v.back ?? "Sage",
      thickness: mm(6),
      length: mm(2440),
      width: mm(1220),
      grain: false,
      cents: 3350,
    },
    backed: !!v.back,
    rotate: true,
    trim: mm(8),
    kerf: mm(3.2),
  }
  evenBays(p, v.shelves.length)
  v.shelves.forEach((count, j) => evenShelves(p, j, count))
  if (i === 0) {
    p.case.width = mm(1525)
    p.back.length = mm(1525)
    p.back.width = mm(915)
    p.bays[0].shelves = [mm(270), mm(558)]
    p.bays[2].shelves = [mm(270), mm(558)]
    resizeBay(p, 0, mm(390))
    resizeBay(p, 2, mm(390))
    p.bays[1].shelves[0] = mm(332)
  }
  return p
}
function expect(condition: unknown, message: string): asserts condition {
  if (!condition) throw Error(message)
}
function fields(o: unknown, keys: string, kind: string) {
  const expected = keys.split(" ")
  expect(
    o &&
      typeof o === "object" &&
      !Array.isArray(o) &&
      Object.keys(o).length === expected.length &&
      expected.every((k) => Object.hasOwn(o, k)),
    "Invalid or missing " + kind + " fields.",
  )
}
function range(n: number, lo: number, hi: number, label: string, unit: Unit | null = null) {
  const fmt = (x: number) => (unit ? measure(x, unit) : String(x))
  expect(
    Number.isSafeInteger(n) && n >= lo && n <= hi,
    label + " must be " + fmt(lo) + "–" + fmt(hi) + (unit ? " " + unit : "") + ".",
  )
}
function label(s: string, max: number) {
  expect(
    typeof s === "string" &&
      s.trim() &&
      s.length <= max &&
      !/[\ud800-\udfff]/u.test(s) &&
      !/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069\ufffe\uffff]/.test(s) &&
      !/^[=+@-]/.test(s.trim()),
    "Use 1–" + max + " plain characters for names. Avoid formula prefixes.",
  )
}
export function validate(raw: unknown): Project {
  fields(
    raw,
    "format version title unit width height depth quantity bays case back backed rotate trim kerf",
    "project",
  )
  const p = raw as Project
  expect(p.format === "panelrook" && p.version === 1, "Expected a PanelRook version 1 project.")
  const u = p.unit
  expect(u === "mm" || u === "in", "Units must be mm or in.")
  label(p.title, 56)
  range(p.width, mm(100), mm(4500), "Module width", u)
  range(p.height, mm(100), mm(4500), "Module height", u)
  range(p.depth, mm(50), mm(1500), "Module depth", u)
  range(p.quantity, 1, 12, "Quantity")
  range(p.kerf, 0, mm(20), "Kerf", u)
  range(p.trim, 0, mm(200), "Edge trim", u)
  expect(!p.trim || p.trim >= p.kerf, "Trim includes the kerf. Set it to zero or at least the kerf.")
  expect(typeof p.backed === "boolean" && typeof p.rotate === "boolean", "Invalid back or rotation flag.")
  for (const s of [p.case, p.back]) {
    fields(s, "name finish thickness length width grain cents", "stock")
    label(s.name, 32)
    expect(finishes.includes(s.finish) && typeof s.grain === "boolean", "Invalid stock finish or grain.")
    range(s.thickness, mm(1), mm(100), "Panel thickness", u)
    range(s.length, mm(100), maxLength, "Sheet length", u)
    range(s.width, mm(100), maxLength, "Sheet width", u)
    range(s.cents, 0, 9999999, "Sheet cost in cents")
    if (s === p.case || p.backed)
      expect(Math.min(s.length, s.width) > p.trim * 2, "Trim leaves no usable sheet.")
  }
  expect(caseDepth(p) >= mm(10), "Leave at least 10 mm of depth ahead of the back.")
  expect(Array.isArray(p.bays), "Expected an array of bays.")
  range(p.bays.length, 1, 6, "Bay count")
  for (const b of p.bays) {
    fields(b, "width shelves", "bay")
    range(b.width, mm(10), p.width, "Clear bay width", u)
    expect(Array.isArray(b.shelves), "Expected a list of shelf positions.")
    range(b.shelves.length, 0, 10, "Shelves per bay")
    for (const pos of b.shelves) range(pos, 0, p.height, "Shelf position", u)
    expect(
      openings(p, b).every((g) => g >= mm(10)),
      "Leave 10 mm clear above and below each shelf, in ascending order.",
    )
  }
  expect(
    p.bays.reduce((sum, b) => sum + b.width, 0) === freeWidth(p),
    "Bay widths and uprights must add up to module width.",
  )
  return p
}
export const letter = (index: number) => String.fromCharCode(65 + index)
export function parts(p: Project): Part[] {
  const {
    width: w,
    height: h,
    case: { thickness: t },
  } = p
  const d = caseDepth(p),
    inner = insideHeight(p)
  const side = (id: string, name: string, x: number, y: number, dy: number): Part => ({
    id,
    name,
    material: "case",
    x,
    y,
    z: 0,
    dx: t,
    dy,
    dz: d,
    length: dy,
    width: d,
  })
  const flat = (id: string, name: string, x: number, y: number, dx: number, bay?: number): Part => ({
    id,
    name,
    material: "case",
    x,
    y,
    z: 0,
    dx,
    dy: t,
    dz: d,
    length: dx,
    width: d,
    bay,
  })
  const result = [
    side("L", "Left side", 0, 0, h),
    side("R", "Right side", w - t, 0, h),
    flat("T", "Top", t, h - t, w - 2 * t),
    flat("B", "Bottom", t, 0, w - 2 * t),
  ]
  let x = t
  for (const [i, bay] of p.bays.entries()) {
    if (i) result.push(side("V" + i, "Divider " + i, x - t, t, inner))
    bay.shelves.forEach((height, j) =>
      result.push(flat(letter(i) + (j + 1), "Shelf " + letter(i) + (j + 1), x, height + t, bay.width, i)),
    )
    x += bay.width + t
  }
  if (p.backed)
    result.push({
      id: "BK",
      name: "Overlay back",
      material: "back",
      x: 0,
      y: 0,
      z: d,
      dx: w,
      dy: h,
      dz: p.back.thickness,
      length: w,
      width: h,
    })
  return result
}
