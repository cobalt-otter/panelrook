import { type Project, type Finish, type Part, measure, letter, openings, parts } from "./model.ts"
import { type Sheet } from "./nest.ts"

export const esc = (s: string) =>
  s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;")
export const colors: Record<Finish, [string, string, string]> = {
  "Honey oak": ["#eac08a", "#c38c52", "#8a5c34"],
  "Pale ash": ["#f4e4c6", "#d9c099", "#917957"],
  Walnut: ["#b27a52", "#7d4e34", "#513324"],
  Sage: ["#b4bda6", "#859482", "#4f6055"],
  Ink: ["#657479", "#414c51", "#283237"],
}
type Point = [number, number]
type Vector = [number, number, number]
const point = ([x, y]: Point) => x + "," + y
const plus = ([x, y]: Point, [a, b]: Point): Point => [x + a, y + b]
const mul = ([x, y]: Point, n: number): Point => [x * n, y * n]
function frame(w: number, h: number, title: string, body: string) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(title)}" font-family="ui-monospace,Menlo,monospace"><title>${esc(title)}</title>${body}</svg>`
}
function dimension(a: Point, b: Point, distance: number, label: string, size: number) {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]]
  const len = Math.hypot(dx, dy)
  if (len < 1) return ""
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI,
    dir = Math.sign(distance)
  const flip = angle > 90 || angle < -90 ? 180 : 0
  const textOffset = len < label.length * size * 0.65 ? 12 + size * label.length * 0.33 : len / 2
  return `<g transform="translate(${point(a)}) rotate(${angle})" pointer-events="none">
    <path d="M0 ${4 * dir}V${distance + 7 * dir} M${len} ${4 * dir}V${distance + 7 * dir}" stroke="#677271" stroke-opacity=".66" stroke-width=".85"/>
    <path d="M-4 ${distance}h${len + 8}M-4 ${distance + 4}l8 -8M${len - 4} ${distance + 4}l8 -8" stroke="#3f514e" stroke-width="1.1"/>
    <text transform="translate(${textOffset} ${distance + dir * 12}) rotate(${flip})" font-weight="600" fill="#2c3a38" stroke="#faf9f4" stroke-width="4" stroke-linejoin="round" paint-order="stroke" font-size="${size}" text-anchor="middle" dy=".34em">${label}</text>
  </g>`
}
function grain(prefix: string) {
  let state = 9
  const rnd = () => (state = (state * 16807) % 2147483647) / 2147483647
  let lines = ""
  for (let i = 0; i < 64; i++) {
    const y = i * 3.3,
      drift = rnd() * 12 - 6
    const start = i % 3 ? -5 : rnd() * 420
    lines += `<path d="M${start} ${y} Q${160 + start * 0.7} ${y + drift * 3} ${350 + start * 0.45} ${y + drift} T${735} ${y}" stroke="${i % 4 ? "#603409" : "#fff6d8"}" stroke-width="${0.45 + rnd() * 1.5}" opacity="${0.18 + rnd() * 0.46}"/>`
  }
  for (let i = 0; i < 5; i++)
    lines += `<path d="M88 ${91 - i * 4} Q226 ${75 - i * 8} 351 ${88 - i * 4} T681 ${91 - i * 3} Q441 ${91 + i * 4} 263 ${92 + i * 3} T88 ${91 - i * 4}" stroke="#814818" stroke-width="1.25" opacity=".38"/>`
  return `<pattern id="${prefix}grain" width="720" height="204" patternUnits="userSpaceOnUse"><g fill="none">${lines}</g></pattern>`
}
export interface Camera {
  yaw: number
  pitch: number
  explode: number
  zoom: number
  pan: Point
}
export const home = (): Camera => ({ yaw: 30, pitch: 18, explode: 0, zoom: 1, pan: [0, 0] })
export function modelSVG(
  p: Project,
  cam: Camera,
  selected = "",
  W = 960,
  H = 680,
  prefix = "m",
  editable = false,
) {
  const { width: w, height: h, depth: d } = p
  const all = parts(p),
    back = all.find((a) => a.id === "BK")
  const yaw = (cam.yaw * Math.PI) / 180,
    pitch = (cam.pitch * Math.PI) / 180
  const s = Math.sin(yaw),
    c = Math.cos(yaw),
    sp = Math.sin(pitch),
    cp = Math.cos(pitch)
  const front = !pitch && !yaw,
    right = yaw >= 0
  const compact = W < 500,
    size = compact ? 11 : 13,
    margin = compact ? 24 : 32
  const unit = (n: number) => measure(n, p.unit)
  const distance = (cam.explode / 100) * Math.min(w, h) * 0.39
  const offset = (a: Part): Vector => {
    if (a.material === "back") return [0, 0, distance * 1.35]
    const center = (a.x + a.dx / 2) / w - 0.5
    const vertical = (a.y + a.dy / 2) / h - 0.5
    const x = a.id === "L" ? -distance : a.id === "R" ? distance : center * distance * 1.25
    const z = a.bay !== undefined ? -distance * 0.68 : a.id.startsWith("V") ? -distance * 0.22 : 0
    return [x, vertical * distance * (a.bay === undefined ? 2 : 1.3), z]
  }
  const loc = (a: Part): Vector => {
    const [x, y, z] = offset(a)
    return [x + a.x, y + a.y, z + a.z]
  }
  const project = (x: number, y: number, z: number): Point => [c * x + s * z, sp * (s * x - c * z) - cp * y]
  const bounds: Point[] = []
  for (const a of all) {
    const [x, y, z] = loc(a)
    for (const i of [x, x + a.dx])
      for (const j of [y, y + a.dy]) for (const k of [z, z + a.dz]) bounds.push(project(i, j, k))
  }
  const xs = bounds.map((a) => a[0]),
    ys = bounds.map((a) => a[1])
  const x0 = Math.min(...xs),
    x1 = Math.max(...xs),
    y0 = Math.min(...ys),
    y1 = Math.max(...ys)
  const padX = compact ? 42 : 56,
    padY = compact ? 39 : 49
  const scale =
    Math.max(0.000001, Math.min((W - 2 * padX) / (x1 - x0), (H - 2 * padY) / (y1 - y0))) * cam.zoom
  const origin: Point = [
    W / 2 - ((x1 + x0) * scale) / 2 + cam.pan[0],
    H / 2 - ((y1 + y0) * scale) / 2 + cam.pan[1] - (compact ? 9 : 14),
  ]
  const at = (x: number, y: number, z: number) => plus(origin, mul(project(x, y, z), scale))
  const defs = `<defs>${grain(prefix)}
    <linearGradient id="${prefix}light" x1="0" y1="0" x2=".93" y2=".45"><stop stop-color="#fffbe8" stop-opacity=".21"/><stop offset="1" stop-color="#5a2607" stop-opacity=".09"/></linearGradient>
    <linearGradient id="${prefix}shade" x2="0" y2="1"><stop stop-color="#291b0a" stop-opacity=".05"/><stop offset="1" stop-color="#291b0a" stop-opacity=".42"/></linearGradient>
    <linearGradient id="${prefix}recess" x2=".35" y2="1"><stop stop-color="#172117" stop-opacity=".4"/><stop offset="1" stop-color="#1e2618" stop-opacity=".05"/></linearGradient>
    <linearGradient id="${prefix}ao" x2="0" y2="1"><stop stop-color="#14150d" stop-opacity=".42"/><stop offset=".2" stop-color="#242618" stop-opacity=".18"/><stop offset=".73" stop-color="#242618" stop-opacity=".02"/><stop offset="1" stop-color="#272414" stop-opacity=".21"/></linearGradient>
    <linearGradient id="${prefix}sides"><stop stop-color="#20160a" stop-opacity=".32"/><stop offset=".24" stop-color="#231a0a" stop-opacity=".04"/><stop offset=".81" stop-color="#281807" stop-opacity="0"/><stop offset="1" stop-color="#38290f" stop-opacity=".17"/></linearGradient>
    <filter id="${prefix}blur" x="-40%" y="-80%" width="180%" height="260%"><feGaussianBlur stdDeviation="${Math.max(2, scale * h * 0.025)}"/></filter>
  </defs>`
  const ref = (name: string) => "url(#" + prefix + name + ")"
  const shadow = [at(0, 0, 0), at(w, 0, 0), at(w, 0, d), at(0, 0, d)].map(point).join(" ")
  const ground = front
    ? ""
    : `<polygon points="${shadow}" transform="translate(2 6)" filter="${ref("blur")}" fill="#4d361a" opacity="${0.28 - cam.explode * 0.0016}"/>`
  function contactShadows() {
    if (!back || distance || front) return ""
    let x = p.case.thickness,
      result = ""
    for (const bay of p.bays) {
      let y = p.case.thickness
      for (const gap of openings(p, bay)) {
        const a = at(x, y + gap, back.z)
        const along = mul(project(bay.width, 0, 0), scale)
        const down = mul(project(0, -gap, 0), scale)
        result += `<g pointer-events="none" transform="matrix(${along} ${down} ${a})"><rect width="1" height="1" fill="${ref("ao")}"/><rect width="1" height="1" fill="${ref("sides")}"/></g>`
        y += gap + p.case.thickness
      }
      x += bay.width + p.case.thickness
    }
    return result
  }
  function panel(a: Part) {
    const [x, y, z] = loc(a),
      { dx, dy, dz } = a
    const active = selected === a.id
    const finish = p[a.material].finish
    const palette = colors[finish],
      wood = finish !== "Ink" && finish !== "Sage"
    const horizontal = a.id === "T" || a.id === "B" || a.bay !== undefined
    const lines = [at(x, y, z), at(x + dx, y, z), at(x, y + dy, z), at(x, y, z + dz)]
    function face(
      o: Point,
      u: Point,
      v: Point,
      l: number,
      b: number,
      tone: number,
      light: string,
      edge = false,
    ) {
      const U = mul(plus(u, mul(o, -1)), 1000 / l),
        V = mul(plus(v, mul(o, -1)), 1000 / b)
      const base = active ? ["#ffb355", "#f58630", "#b95b1c"][tone] : palette[tone]
      const rect = `width="${l / 1000}" height="${b / 1000}"`
      return `<g transform="matrix(${U} ${V} ${o})"><rect ${rect} fill="${base}"/>
        ${wood ? `<rect ${rect} fill="${ref("grain")}" opacity="${edge ? 0.21 : 0.52}"/>` : ""}
        <rect ${rect} fill="${ref(light)}"/>
        <rect ${rect} fill="none" stroke="${active ? "#a2420c" : palette[2]}" stroke-opacity=".9" stroke-width="${active ? 1.6 : 0.77}" vector-effect="non-scaling-stroke"/>
        ${edge && wood ? `<path d="M0 ${b / 3800}H${l / 1000}M0 ${b / 1300}H${l / 1000}" stroke="#895224" opacity=".25" stroke-width=".55" vector-effect="non-scaling-stroke"/>` : ""}</g>`
    }
    let result = ""
    if (pitch) {
      const top = lines[2],
        along = at(x + dx, y + dy, z),
        across = at(x, y + dy, z + dz)
      const inside = horizontal && a.id !== "T" && !distance
      result += face(top, along, across, dx, dz, horizontal ? 0 : 1, inside ? "shade" : "light")
    }
    if (yaw) {
      const sx = x + (right ? dx : 0)
      const outer = a.id === (right ? "R" : "L")
      result += face(
        at(sx, y, z),
        at(sx, y + dy, z),
        at(sx, y, z + dz),
        dy,
        dz,
        outer ? 1 : horizontal ? 1 : 2,
        outer || distance ? "light" : "shade",
      )
    }
    if (horizontal || a === back)
      result += face(
        lines[2],
        at(x + dx, y + dy, z),
        lines[0],
        dx,
        dy,
        0,
        a === back ? "recess" : "light",
        horizontal,
      )
    else result += face(lines[0], lines[2], lines[1], dy, dx, 0, "light", true)
    if (a === back && !active) result += contactShadows()
    return `<g data-id="${a.id}" class="solid"><title>${a.id} · ${a.name} · ${unit(a.length)} × ${unit(a.width)} ${p.unit}</title>${result}</g>`
  }
  // Painter's order follows the cabinet partitions, from the far side to the camera.
  const byId = (id: string) => all.find((a) => a.id === id)!
  const middle = all
    .filter((a) => a.bay !== undefined || a.id.startsWith("V"))
    .sort((a, b) => (a.x - b.x) * (right ? 1 : -1) || a.y - b.y)
  const solids = [byId(right ? "L" : "R"), byId("B"), ...middle, byId("T"), byId(right ? "R" : "L")]
  if (back) solids.unshift(back)
  let overlay = ""
  if (!distance) {
    const x = right ? 0 : w,
      far = w - x,
      dir = right ? 1 : -1
    overlay += dimension(at(0, 0, 0), at(w, 0, 0), margin, unit(w), size)
    overlay += dimension(at(x, 0, 0), at(x, h, 0), -margin * dir, unit(h), size)
    if (!front) overlay += dimension(at(far, 0, 0), at(far, 0, d), margin * dir, unit(d), size)
    if (front) {
      let left = p.case.thickness
      p.bays.forEach((b, i) => {
        let y = p.case.thickness
        const center = left + b.width / 2
        const clear = openings(p, b)
        clear.forEach((gap, j) => {
          const label = unit(b.width) + " × " + unit(gap)
          const text = b.width * scale > label.length * size * 0.59 + 15 ? label : unit(gap)
          if (gap * scale > size + 9 && b.width * scale > text.length * size * 0.59 + 10)
            overlay += `<text x="${at(center, 0, 0)[0]}" y="${at(0, y + gap / 2, 0)[1]}" font-size="${size - 1}" font-weight="500" fill="#21322e" stroke="#f4f5ed" stroke-width="4" paint-order="stroke" stroke-linejoin="round" dy=".35em" text-anchor="middle" pointer-events="none">${text}</text>`
          y += gap + p.case.thickness
          if (!j && b.width * scale > 20)
            overlay += `<text x="${at(center, h, 0)[0]}" y="${at(0, h, 0)[1] - 12}" fill="#495550" text-anchor="middle" font-weight="bold" font-size="13">${letter(i)}</text>`
        })
        left += b.width + p.case.thickness
      })
      if (editable)
        for (const a of all) {
          const shelf = a.bay !== undefined
          if (!shelf && !a.id.startsWith("V")) continue
          const center = at(a.x + a.dx / 2, a.y + a.dy / 2, 0)
          const angle = shelf ? 0 : 90
          overlay += `<g class="grip" data-id="${a.id}" data-scale="${scale}" style="cursor:${shelf ? "ns" : "ew"}-resize" transform="translate(${center}) rotate(${angle})">
          <title>Drag ${a.name.toLowerCase()} to adjust</title>
          <rect x="-15" y="-11" width="30" height="22" fill="transparent"/>
          <rect x="-11" y="-5" width="22" height="10" rx="4" stroke="#a24016" fill="#fffaf1"/>
          <path d="M-5 -1.5h10M-5 1.5h10" stroke="#ac450d" stroke-width="1.3"/></g>`
        }
    }
  } else {
    for (const a of solids) {
      const [x, y, z] = loc(a)
      const pt = at(x + a.dx / 2, y + a.dy / 2, z)
      overlay += `<g pointer-events="none" transform="translate(${pt})"><rect x="-14" y="-9" width="28" height="18" rx="5" fill="${selected === a.id ? "#a13b0a" : "#263633"}"/><text fill="white" text-anchor="middle" font-size="11" y="4">${a.id}</text></g>`
    }
  }
  return frame(
    W,
    H,
    p.title + " · " + (front ? "Front elevation" : "Assembly") + " · " + p.unit,
    defs + ground + solids.map(panel).join("") + overlay,
  )
}

export function sheetSVG(p: Project, s: Sheet, selected = "", step = -1, prefix = "") {
  const stock = p[s.material],
    W = 960,
    H = 560
  const scale = Math.min((W - 96) / stock.length, (H - 82) / stock.width)
  const w = stock.length * scale,
    h = stock.width * scale,
    left = (W - w) / 2,
    top = (H - h) / 2
  const id = prefix + "nest" + s.id
  const unit = (n: number) => measure(n, p.unit)
  const face = colors[stock.finish],
    dark = stock.finish === "Ink" || stock.finish === "Walnut"
  const body = s.placements
    .map((r) => {
      const active = r.key === selected,
        key = r.key + (r.rotated ? " ↻" : "")
      const size = unit(r.w) + " × " + unit(r.h)
      const [rw, rh] = [scale * r.w, scale * r.h]
      const vertical = rh > rw && rw < 112
      const [length, width] = vertical ? [rh, rw] : [rw, rh]
      const font = Math.min(19, length / (key.length * 0.7 + 1), width * 0.6)
      const detail = length > size.length * 8 + 4 && width > 51
      return `<g data-piece="${r.key}" class="solid" transform="translate(${r.x * scale} ${r.y * scale})">
      <title>${r.key} · ${size} ${p.unit} · X ${unit(r.x)} Y ${unit(r.y)}</title>
      <rect width="${rw}" height="${rh}" stroke="${active ? "#b54508" : face[2]}" stroke-width="${active ? 2.5 : 0.9}" fill="${active ? "#ffa34c" : face[0]}"/>
      <g transform="translate(${rw / 2} ${rh / 2}) rotate(${vertical ? -90 : 0})" text-anchor="middle" fill="${dark && !active ? "#fff" : "#302c24"}">
        ${font >= 8 ? `<text font-weight="bold" font-size="${font}" dy="${detail ? "-.08" : ".35"}em">${key}</text>` : ""}
        ${detail ? `<text y="18" font-size="13">${size}</text>` : ""}
      </g></g>`
    })
    .join("")
  const line = s.cuts[step]
  let highlight = ""
  if (line) {
    const { region: r, axis, at } = line
    const k = Math.max(3, p.kerf * scale)
    const path =
      axis === "X"
        ? `M${at * scale} ${r.y * scale}v${r.h * scale}`
        : `M${r.x * scale} ${at * scale}h${r.w * scale}`
    highlight = `<path d="${path}" stroke="#fff" stroke-width="${k + 3}"/><path d="${path}" stroke="#bf3909" stroke-width="${k}"/>`
  }
  return frame(
    W,
    H,
    s.id + " · " + stock.name + " · " + p.unit,
    `<defs><pattern id="${id}" width="9" height="9" patternUnits="userSpaceOnUse"><path d="M-2 2l4 -4M0 9L9 0M7 11l4 -4" stroke="#bdbfb4" stroke-width="1"/></pattern></defs>
    <g transform="translate(${left} ${top})"><rect width="${w}" height="${h}" fill="url(#${id})" stroke="#53615a"/>
      ${body}${highlight}
      ${dimension([0, 0], [w, 0], -21, unit(stock.length) + (stock.grain ? "  →" : ""), 15)}
      ${dimension([0, h], [0, 0], -21, unit(stock.width), 15)}
    </g>`,
  )
}
