import { parts, type Material, type Part, type Project } from "./model.ts"

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}
export interface Piece {
  part: Part
  copy: number
  key: string
}
export interface Placement extends Rect, Piece {
  rotated: boolean
}
export interface Cut {
  region: Rect
  axis: "X" | "Y"
  at: number // low-coordinate edge of the kerf band, absolute from sheet origin
  target: string // part key or "Trim"
}
export interface Sheet {
  material: Material
  id: string
  cuts: Cut[]
  free: Rect[]
  placements: Placement[]
}
export interface Plan {
  sheets: Sheet[]
  missing: Piece[]
  cost: number
  waste: number | null
  count: number
}
type Axis = Cut["axis"]
const area = (r: Rect) => r.w * r.h
export const fill = (s: Sheet) => s.placements.reduce((a, r) => a + area(r), 0)

// Split one live rectangle. Kerf lies wholly on the high coordinate side of "at".
// An exactly kerf-sized strip vanishes. Empty children never enter the free list.
function split(s: Sheet, region: Rect, axis: Axis, at: number, k: number, target: string): [Rect, Rect] {
  s.cuts.push({ region, axis, at, target })
  const { x, y, w, h } = region
  return axis === "X"
    ? [
        { x, y, w: at - x, h },
        { x: at + k, y, w: x + w - at - k, h },
      ]
    : [
        { x, y, w, h: at - y },
        { x, y: at + k, w, h: y + h - at - k },
      ]
}
function sheet(p: Project, material: Material, index: number) {
  const stock = p[material]
  const s: Sheet = {
    id: (material === "case" ? "C" : "K") + (index + 1),
    material,
    cuts: [],
    free: [],
    placements: [],
  }
  let r = { x: 0, y: 0, w: stock.length, h: stock.width }
  const m = p.trim,
    k = p.kerf
  if (m) {
    r = split(s, r, "X", m - k, k, "Trim")[1]
    r = split(s, r, "X", stock.length - m, k, "Trim")[0]
    r = split(s, r, "Y", m - k, k, "Trim")[1]
    r = split(s, r, "Y", stock.width - m, k, "Trim")[0]
  }
  s.free.push(r)
  return s
}
const fits = (space: number, size: number, k: number) => space === size || space >= size + k
type Match = {
  sheet: Sheet
  index: number
  rotated: boolean
  w: number
  h: number
  score: number
  tie: number
}
function pack(p: Project, material: Material, pieces: Piece[], strategy: number) {
  const k = p.kerf,
    stock = p[material]
  const sheets: Sheet[] = [],
    missing: Piece[] = []
  function weight({ part: { length: a, width: b } }: Piece) {
    return [Math.max(a, b), a * b, Math.min(a, b), a][strategy]
  }
  const ordered = [...pieces].sort(
    (a, b) => weight(b) - weight(a) || b.part.length - a.part.length || b.part.width - a.part.width,
  )
  const rotations = !stock.grain && p.rotate ? [false, true] : [false]
  for (const piece of ordered) {
    let best: Match | undefined
    const { length, width } = piece.part
    // Search existing leaves before allocating a fresh sheet.
    for (let si = 0; si <= sheets.length; si++) {
      if (si === sheets.length && best) break
      const s = sheets[si] ?? sheet(p, material, si)
      for (let index = 0; index < s.free.length; index++) {
        const r = s.free[index]
        for (const rotated of rotations) {
          const [w, h] = rotated ? [width, length] : [length, width]
          if (!fits(r.w, w, k) || !fits(r.h, h, k)) continue
          const short = Math.min(r.w - w, r.h - h)
          const score = strategy % 2 ? short : area(r)
          const tie = strategy % 2 ? area(r) : short
          if (!best || score < best.score || (score === best.score && tie < best.tie))
            best = { sheet: s, index, rotated, w, h, score, tie }
        }
      }
    }
    if (!best) {
      missing.push(piece)
      continue
    }
    const { sheet: s, index, rotated, w, h } = best
    if (s !== sheets[sheets.length - 1] && !sheets.includes(s)) sheets.push(s)
    let [r] = s.free.splice(index, 1)
    const vertical = strategy >= 2 ? r.w - w < r.h - h : (r.w - w) * r.h > (r.h - h) * r.w
    const order: Axis[] = vertical ? ["X", "Y"] : ["Y", "X"]
    for (const axis of order) {
      if (axis === "X" ? r.w === w : r.h === h) continue
      const at = axis === "X" ? r.x + w : r.y + h
      const [near, far] = split(s, r, axis, at, k, piece.key)
      r = near
      if (area(far)) s.free.push(far)
    }
    s.placements.push({ ...piece, ...r, rotated })
  }
  return { sheets, missing, cuts: sheets.reduce((n, s) => n + s.cuts.length, 0) }
}
export function nest(p: Project): Plan {
  const pieces = parts(p).flatMap((part) =>
    Array.from({ length: p.quantity }, (_, i) => ({
      part,
      copy: i + 1,
      key: part.id + "." + (i + 1),
    })),
  )
  const sheets: Sheet[] = [],
    missing: Piece[] = []
  for (const material of ["case", "back"] as const) {
    const group = pieces.filter((item) => item.part.material === material)
    if (!group.length) continue
    const candidates = [0, 1, 2, 3].map((strategy) => pack(p, material, group, strategy))
    const best = candidates.sort(
      (a, b) => a.missing.length - b.missing.length || a.sheets.length - b.sheets.length || a.cuts - b.cuts,
    )[0]
    sheets.push(...best.sheets)
    missing.push(...best.missing)
  }
  let used = 0,
    total = 0,
    cost = 0
  for (const s of sheets) {
    const stock = p[s.material]
    used += fill(s)
    total += stock.length * stock.width
    cost += stock.cents
  }
  return { sheets, missing, cost, waste: total ? 1 - used / total : null, count: pieces.length }
}
