import type { Plan, Wall } from "./model";
type Line = { v: boolean; q: number; a: number; b: number; t: number };
const lengthOf = (l: Line) => l.b - l.a;
// A paired stroke is stronger evidence for a wall than an isolated dimension line.
export function pairs(p: Uint8Array, w: number, h: number) {
  const candidates: Line[] = [];
  for (const v of [false, true]) {
    const n = v ? h : w,
      m = v ? w : h,
      lines: Line[] = [];
    for (let q = 0; q < m; q++) {
      let a = -1,
        b = 0,
        hits = 0;
      for (let k = 0; k <= n; k++) {
        if (k < n && p[v ? k * w + q : q * w + k]) {
          if (a < 0) a = k;
          b = k;
          hits++;
        } else if (a >= 0 && (k - b > 5 || k === n)) {
          if (b - a >= 31 && hits > 0.69 * (b - a))
            lines.push({ v, q, a, b, t: 0 });
          a = -1;
          hits = 0;
        }
      }
    }
    if (lines.length > 2000) return [];
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      for (let j = i + 1; j < lines.length; j++) {
        const r = lines[j],
          t = r.q - l.q;
        if (t > 19) break;
        if (t < 4) continue;
        const a = Math.max(l.a, r.a),
          b = Math.min(l.b, r.b),
          q = Math.round((l.q + r.q) / 2);
        if (b - a < 30) continue;
        let white = 0;
        for (let k = a; k <= b; k++) if (!p[v ? k * w + q : q * w + k]) white++;
        if (white > 0.6 * (b - a)) candidates.push({ v, q, a, b, t });
        if (candidates.length > 6000) return [];
      }
    }
  }
  const votes = Array.from({ length: 20 }, (_, i) =>
    candidates.reduce(
      (s, l) => s + lengthOf(l) * Math.max(0, 2 - Math.abs(i - l.t)),
      0,
    ),
  );
  const t = votes.indexOf(Math.max(...votes));
  const out: Line[] = [];
  for (const c of candidates.sort((a, b) => lengthOf(b) - lengthOf(a))) {
    if (Math.abs(c.t - t) > 2) continue;
    const near = out.find(
      (l) =>
        l.v === c.v &&
        Math.abs(l.q - c.q) <= 3 &&
        Math.max(l.a, c.a) - Math.min(l.b, c.b) < t * 2,
    );
    if (near) {
      near.a = Math.min(near.a, c.a);
      near.b = Math.max(near.b, c.b);
    } else out.push({ ...c, t });
  }
  return out;
}

type Point = [number, number];
// Split paired lines at crossings and walk the faces of the planar graph.
function boundary(lines: Line[]) {
  const adj = new Map<Point, Point[]>(),
    points = new Map<string, Point>();
  const cuts = lines.map(() => new Set<Point>());
  for (const [i, h] of lines.entries())
    if (!h.v) {
      for (const [j, v] of lines.entries())
        if (v.v) {
          const pad = h.t * 1.8;
          if (
            v.q < h.a - pad ||
            v.q > h.b + pad ||
            h.q < v.a - pad ||
            h.q > v.b + pad
          )
            continue;
          const key = v.q + "," + h.q;
          const p: Point = points.get(key) ?? [v.q, h.q];
          points.set(key, p);
          cuts[i].add(p);
          cuts[j].add(p);
          adj.set(p, []);
        }
    }
  for (const set of cuts) {
    const sorted = [...set].sort(([x, y], [u, v]) => x - u + y - v);
    for (let i = 1; i < sorted.length; i++) {
      const a = sorted[i - 1],
        b = sorted[i];
      adj.get(a)!.push(b);
      adj.get(b)!.push(a);
    }
  }
  for (const [[x, y], neighbors] of adj)
    neighbors.sort(
      ([a, b], [c, d]) => Math.atan2(b - y, a - x) - Math.atan2(d - y, c - x),
    );
  let best: Point[] = [],
    largest = 0;
  const seen = new Set<string>();
  for (const [start, neighbors] of adj)
    for (const next of neighbors) {
      let a = start,
        b = next;
      const path: Point[] = [];
      while (!seen.has(a + ">" + b)) {
        seen.add(a + ">" + b);
        const i = path.indexOf(a);
        if (i >= 0) path.length = i;
        path.push(a);
        const list = adj.get(b)!;
        const c = list[(list.indexOf(a) + 1) % list.length];
        a = b;
        b = c;
      }
      if (path.length < 4) continue;
      const ring = path.filter(([x, y], i) => {
        const prev = path[(i + path.length - 1) % path.length],
          next = path[(i + 1) % path.length];
        return prev[0] !== next[0] && prev[1] !== next[1];
      });
      const area =
        Math.abs(
          ring.reduce((sum, [x, y], i) => {
            const [u, v] = ring[(i + 1) % ring.length];
            return sum + x * v - y * u;
          }, 0),
        ) / 2;
      if (area > largest) {
        best = ring;
        largest = area;
      }
    }
  return { best, largest };
}

export function trace(
  p: Uint8Array,
  w: number,
  h: number,
  width: number,
  height: number,
  gray?: Uint8Array,
): Plan | null {
  const raw = pairs(p, w, h);
  if (raw.length < 4 || raw.length > 400) return null;
  const t = raw[0].t;
  const lines: Line[] = [];
  for (const l of raw) {
    const match = lines.find(
      (r) =>
        r.v === l.v &&
        Math.abs(r.q - l.q) <= t * 1.3 &&
        Math.max(r.a, l.a) - Math.min(r.b, l.b) <= t * 2,
    );
    if (match) {
      match.a = Math.min(match.a, l.a);
      match.b = Math.max(match.b, l.b);
    } else lines.push(l);
  }
  const { best, largest } = boundary(lines);
  if (largest < w * h * 0.105 || best.length < 4 || best.length > 100)
    return null;
  const X = best.map((p) => p[0]),
    Y = best.map((p) => p[1]);
  const left = Math.min(...X),
    right = Math.max(...X),
    up = Math.min(...Y),
    bottom = Math.max(...Y);
  const dx = right - left + t,
    dy = bottom - up + t;
  const dims = gray && dimensions(gray, w, h, left - t / 2, up - t / 2, dx, dy);
  width = dims?.width ?? width;
  const m = (v: number) => +((v * width) / dx).toFixed(3);
  const depth = dims?.depth ?? m(dy);
  const x = (u: number) => m(u - left + t / 2),
    y = (v: number) => +(((v - up + t / 2) * depth) / dy).toFixed(3);
  const walls: Wall[] = [];
  const inside = (a: number, b: number) =>
    best.reduce((ok, [u, v], i) => {
      const [, r] = best[(i + 1) % best.length];
      return v > b !== r > b && a < u ? !ok : ok;
    }, false);
  // The graph follows wall centres. Offset corners to the outside faces.
  const outline: Point[] = best.map(([u, v], i) => {
    const prev = best[(i + best.length - 1) % best.length],
      next = best[(i + 1) % best.length];
    const dy = Math.sign(prev[1] + next[1] - 2 * v),
      dx = Math.sign(prev[0] + next[0] - 2 * u);
    const offset = ((inside(u + dx * 0.25, v + dy * 0.25) ? -1 : 1) * t) / 2;
    return [x(u + dx * offset), y(v + dy * offset)];
  });
  for (const l of lines) {
    const { v, q } = l;
    if (q < (v ? left : up) || q > (v ? right : bottom)) continue;
    const snap = (k: number) => {
      const near = lines.filter(
        (r) =>
          r.v !== v &&
          r.a - t * 2 <= q &&
          q <= r.b + t * 2 &&
          Math.abs(r.q - k) <= t * 2,
      );
      return (
        near.sort((a, b) => Math.abs(a.q - k) - Math.abs(b.q - k))[0]?.q ?? k
      );
    };
    const a = Math.max(v ? up : left, snap(l.a)),
      b = Math.min(v ? bottom : right, snap(l.b));
    if (b - a < t * 4) continue;
    const joins = lines.filter(
      (r) => r.v !== v && r.q >= a && r.q <= b && r.a - t <= q && q <= r.b + t,
    );
    if (!joins.length) continue;
    if (joins.length === 1 && b - a < t * 10) continue;
    const mid = (a + b) / 2;
    if (![-1, 1].some((d) => (v ? inside(q + d, mid) : inside(mid, q + d))))
      continue;
    walls.push(
      v ? [x(q), y(a), x(q), y(b), m(t)] : [x(a), y(q), x(b), y(q), m(t)],
    );
  }
  if (walls.length < 4 || walls.length > 100) return null;
  const result: Plan = {
    width,
    height,
    depth,
    outline,
    walls,
    scale: dims?.scale ?? "estimate",
  };
  return gray
    ? details(result, gray, w, left - t / 2, up - t / 2, dx, dy)
    : result;
}
import { dimensions } from "./dimensions";
import { details } from "./features";
