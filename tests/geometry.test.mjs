import { test } from "node:test"
import assert from "node:assert/strict"
import {
  preset,
  presets,
  validate,
  parts,
  resize,
  resizeBay,
  movePanel,
  evenBays,
  evenShelves,
  mm,
  openings,
  parseLength,
  measure,
} from "../src/model.ts"
import { nest, fill } from "../src/nest.ts"

const rect = ({ x, y, w, h }) => [x, y, w, h].join()
function replay(p, s) {
  const { length, width } = p[s.material]
  const live = new Set([rect({ x: 0, y: 0, w: length, h: width })])
  const add = (r) => {
    assert.ok(r.w >= 0 && r.h >= 0)
    if (r.w && r.h) {
      assert.equal(live.has(rect(r)), false)
      live.add(rect(r))
    }
  }
  const k = p.kerf
  for (const { axis, region, at, target } of s.cuts) {
    assert.ok(live.delete(rect(region)), "each cut spans one currently live rectangle")
    const { x, y, w, h } = region
    if (target !== "Trim") assert.ok(s.placements.some((q) => q.key === target))
    if (axis === "X") {
      add({ x, y, w: at - x, h })
      add({ x: at + k, y, w: w - (at - x) - k, h })
    } else {
      assert.equal(axis, "Y")
      add({ x, y, w, h: at - y })
      add({ x, y: at + k, w, h: h - (at - y) - k })
    }
  }
  for (const r of [...s.placements, ...s.free])
    assert.ok(live.delete(rect(r)), "final part/offcut must be an isolated leaf")
  for (const leaf of live) {
    const [x, y, w, h] = leaf.split(",").map(Number)
    assert.ok(
      x + w <= p.trim || y + h <= p.trim || x >= length - p.trim || y >= width - p.trim,
      "only trim may remain",
    )
  }
}
function check(p) {
  validate(p)
  const result = nest(p)
  const all = parts(p)
  const expected = new Map()
  for (const [i, a] of all.entries()) {
    for (let n = 1; n <= p.quantity; n++) expected.set(a.id + "." + n, a)
    for (const [key, outer] of [
      ["x", "width"],
      ["y", "height"],
      ["z", "depth"],
    ]) {
      assert.ok(a[key] >= 0 && a["d" + key] > 0 && a[key] + a["d" + key] <= p[outer])
    }
    for (const b of all.slice(0, i)) {
      assert.ok(
        ["x", "y", "z"].some((k) => a[k] + a["d" + k] <= b[k] || b[k] + b["d" + k] <= a[k]),
        "solid overlap",
      )
    }
    assert.equal(a.dx * a.dy * a.dz, a.length * a.width * p[a.material].thickness)
  }
  assert.equal(result.count, expected.size)
  let gross = 0,
    used = 0,
    cost = 0
  for (const s of result.sheets) {
    const stock = p[s.material]
    assert.ok(s.placements.length)
    replay(p, s)
    gross += stock.length * stock.width
    cost += stock.cents
    used += fill(s)
    for (const [i, r] of s.placements.entries()) {
      assert.deepEqual(r.part, expected.get(r.key))
      expected.delete(r.key)
      assert.equal(r.part.material, s.material)
      assert.ok(!r.rotated || (!stock.grain && p.rotate))
      assert.deepEqual([r.w, r.h], r.rotated ? [r.part.width, r.part.length] : [r.part.length, r.part.width])
      assert.ok(Math.min(r.x, r.y, stock.length - r.x - r.w, stock.width - r.y - r.h) >= p.trim)
      for (const q of s.placements.slice(0, i)) {
        const gap = Math.max(r.x - q.x - q.w, q.x - r.x - r.w, r.y - q.y - q.h, q.y - r.y - r.h)
        assert.ok(gap >= p.kerf, "kerf or overlap")
      }
    }
  }
  for (const r of result.missing) {
    assert.deepEqual(r.part, expected.get(r.key))
    const stock = p[r.part.material]
    const legal = (s, n) => s - 2 * p.trim === n || s - 2 * p.trim >= n + p.kerf
    const fits = (a, b) => legal(stock.length, a) && legal(stock.width, b)
    assert.ok(
      !fits(r.part.length, r.part.width) && (stock.grain || !p.rotate || !fits(r.part.width, r.part.length)),
    )
    expected.delete(r.key)
  }
  assert.equal(expected.size, 0)
  assert.equal(result.cost, cost)
  assert.equal(result.waste, gross ? 1 - used / gross : null)
  return result
}
test("all presets are reproducible, complete and exact after JSON reload", () => {
  presets.forEach((_, i) => {
    const p = preset(i)
    const result = check(p)
    assert.equal(result.missing.length, 0)
    assert.deepEqual(nest(validate(JSON.parse(JSON.stringify(p)))), result)
  })
})
test("display conversions round trip to a micrometre", () => {
  for (const u of ["mm", "in"])
    for (let i = 0; i < 6000001; i += 311) assert.equal(parseLength(measure(i, u), u), i)
  assert.equal(parseLength("1 1/2", "in"), 38100)
  assert.equal(parseLength("7/16", "in"), 11113)
  for (const raw of ["", "-1", "1/0", "NaN", "5mm", "0x10", "1e2"])
    assert.throws(() => parseLength(raw, "in"))
})
test("invalid, overlapping and unsafe projects fail closed", () => {
  for (const mutation of [
    (p) => p.width++,
    (p) => p.bays[0].shelves.reverse(),
    (p) => (p.bays[1].shelves = [0]),
    (p) => (p.height = NaN),
    (p) => (p.unit = "ft"),
    (p) => (p.trim = 1),
    (p) => (p.quantity = 13),
    (p) => (p.title = " =cmd"),
    (p) => (p.case.grain = "false"),
    (p) => (p.back.finish = "red"),
    (p) => (p.back.thickness = p.depth),
    (p) => (p.back.other = 0),
    (p) => (p.version = 2),
    (p) => (p.bays = [null]),
    (p) => (p.bays.length = 0),
    (p) => (p.kerf = 1.1),
  ]) {
    const p = preset()
    mutation(p)
    assert.throws(() => validate(p))
  }
  for (const v of [null, {}, [], { constructor: "oops" }]) assert.throws(() => validate(v))
})
test("exact fit, thin sliver, full kerf, disabled rotation and constrained grain", () => {
  const p = preset()
  p.back.length = p.height + 2 * p.trim
  p.back.width = p.width + 2 * p.trim
  assert.equal(check(p).sheets.at(-1).placements[0].rotated, true)
  p.rotate = false
  assert.equal(check(p).missing[0].part.id, "BK")
  p.rotate = true
  p.back.grain = true
  assert.equal(check(p).missing.length, 1)
  p.back.grain = false
  p.back.length++
  assert.equal(check(p).missing.length, 1)
  p.back.length += p.kerf - 1
  assert.equal(check(p).missing.length, 0)
  p.case.length = p.back.length = mm(100)
  assert.equal(check(p).sheets.length, 0)
})
test("proportional edits preserve totals and clear openings", () => {
  const p = preset()
  resizeBay(p, 2, mm(425))
  resize(p, "width", mm(1793.5))
  resize(p, "height", mm(720))
  resize(p, "thickness", mm(24))
  for (const b of p.bays) assert.ok(openings(p, b).every((h) => h >= mm(10)))
  check(p)
})
test("seeded synthetic designs replay every split, including trim and repeats", () => {
  let seed = 3579024
  const random = (n) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed % n
  }
  for (let i = 0; i < 160; i++) {
    const p = preset()
    p.quantity = 1 + random(4)
    p.width = mm(600 + random(2001))
    p.height = mm(450 + random(2401))
    p.depth = mm(101 + random(700))
    p.case.thickness = mm(4 + random(23))
    p.kerf = [0, 1, 3200, 5000][random(4)]
    p.trim = [0, p.kerf, p.kerf + random(10001)][random(3)]
    p.backed = random(3) !== 0
    p.rotate = random(3) !== 0
    for (const s of [p.case, p.back]) {
      s.grain = random(3) === 0
      s.length = mm(900 + random(2700))
      s.width = mm(500 + random(1400))
    }
    evenBays(p, 1 + random(6))
    for (let j = 0; j < p.bays.length; j++) evenShelves(p, j, random(9))
    check(p)
  }
})

test("front handles clamp both ends and preserve adjacent dimensions", () => {
  for (const unit of ["mm", "in"]) {
    const p = preset()
    p.unit = unit
    for (const sign of [-1, 1]) {
      const shelf = movePanel(p, "A1", sign * 1e9)
      assert.equal(openings(shelf, shelf.bays[0])[sign > 0 ? 1 : 0], mm(10))
      check(shelf)
      const divider = movePanel(p, "V2", sign * 1e9)
      assert.equal(divider.bays[sign > 0 ? 2 : 1].width, mm(10))
      assert.deepEqual(divider.bays[0], p.bays[0])
      check(divider)
    }
    assert.deepEqual(p.bays, preset().bays)
  }
})

test("decimal, mixed and improper inch fractions round half a micrometre upward", () => {
  for (const text of ["1 69/400", "1-69/400", "469/400", "1.1725", "001.1725000"]) {
    assert.equal(parseLength(text, "in"), 29782, text)
  }
  for (const text of ["1.17249999999999999999999", "117249999999999/100000000000000"]) {
    assert.equal(parseLength(text, "in"), 29781, text)
  }
  assert.equal(parseLength("128.0005", "mm"), 128001)
  assert.equal(parseLength("128.000499999999999999999", "mm"), 128000)
  assert.equal(parseLength("128.000500000000000000001", "mm"), 128001)
  assert.equal(parseLength(".0005", "mm"), 1)
  assert.equal(parseLength(" .25 ", "in"), 6350)
  assert.equal(parseLength("128.", "mm"), 128000)
  assert.equal(parseLength("6000.0004", "mm"), 6000000)
  for (const text of [
    "1".repeat(10000),
    "0".repeat(33),
    "1/" + "9".repeat(31),
    "6000.0005",
    "9007199254740993",
  ]) {
    assert.throws(() => parseLength(text, "mm"))
    assert.throws(() => parseLength(text, "in"))
  }
  assert.throws(() => parseLength("1 1/00", "in"))
  assert.throws(() => parseLength("1/64", "mm"))
  for (let n = 0; n <= 200; n++) {
    // (n + 69/400) inches is n*25400 + 4381.5 micrometres.
    for (const text of [n + " 69/400", 400 * n + 69 + "/400", n + ".1725"])
      assert.equal(parseLength(text, "in"), n * 25400 + 4382)
  }
})

test("rounded dimensions preserve an exact-fit back sheet", () => {
  const p = preset(1)
  p.trim = 0
  p.back.length = 128001
  p.back.width = p.height
  resize(p, "width", parseLength("128.0005", "mm"))
  const plan = check(p)
  assert.deepEqual(plan.missing, [])
  assert.equal(plan.sheets.at(-1).material, "back")
  assert.equal(plan.sheets.at(-1).cuts.length, 0)
  resize(p, "width", parseLength("128.000499", "mm"))
  assert.deepEqual(
    check(p).missing.map((r) => r.key),
    ["BK.1"],
  )
})
