import type { Plan, Opening, Wall, Stair } from "./model";
const round = (x: number) => +x.toFixed(3);
type Pixel = (x: number, y: number) => boolean;
// Look for regularly spaced tread lines between parallel walls.
function stairs(plan: Plan, ink: Pixel, px: number, py: number) {
  let best: Stair | undefined,
    score = 0;
  for (const vertical of [true, false]) {
    const sides = plan.walls.filter(([x, , u]) => (x === u) === vertical);
    const along = vertical ? py : px,
      across = vertical ? px : py;
    for (const l of sides)
      for (const r of sides) {
        const i = vertical ? 0 : 1,
          j = vertical ? 1 : 0;
        const a = l[i] + l[4] / 2,
          b = r[i] - r[4] / 2;
        if (b - a < 0.68 || b - a > 1.9) continue;
        const start = Math.max(l[j], r[j]),
          end = Math.min(l[vertical ? 3 : 2], r[vertical ? 3 : 2]);
        if (end - start < 1.3) continue;
        const lines: number[] = [];
        for (let q = Math.round(start * along); q <= end * along; q++) {
          let count = 0;
          for (let k = 1; k <= 30; k++) {
            const s = Math.round((a + ((b - a) * k) / 31) * across);
            if (vertical ? ink(s, q) : ink(q, s)) count++;
          }
          if (count >= 21 && q - (lines.at(-1) ?? -99) > 3) lines.push(q);
        }
        for (let k = 0; k + 5 < lines.length; k++) {
          const step = lines[k + 1] - lines[k];
          if (step < 0.17 * along || step > 0.38 * along) continue;
          let last = lines[k],
            hits = 1;
          for (const q of lines.slice(k + 1)) {
            if (q - last > step * 2.25) break;
            if (
              Math.abs(q - last - step) <= Math.max(2, step * 0.16) ||
              Math.abs(q - last - 2 * step) <= 2
            ) {
              hits++;
              last = q;
            }
          }
          if (hits < 6 || hits <= score) continue;
          score = hits;
          const from = lines[k] / along,
            to = Math.min(end, last / along + (0.5 * step) / along);
          best = {
            x: round(vertical ? a : from),
            y: round(vertical ? from : a),
            width: round(vertical ? b - a : to - from),
            depth: round(vertical ? to - from : b - a),
            axis: vertical ? "y" : "x",
            steps: Math.round((last - lines[k]) / step) + 1,
          };
        }
      }
  }
  return best;
}
function isEdge(plan: Plan, wall: Wall) {
  const [x, y, u, v, t] = wall;
  return plan.outline?.some(([a, b], i, ring) => {
    const [c, d] = ring[(i + 1) % ring.length];
    return y === v
      ? b === d &&
          Math.abs(b - y) < t &&
          Math.min(a, c) < u &&
          Math.max(a, c) > x
      : a === c &&
          Math.abs(a - x) < t &&
          Math.min(b, d) < v &&
          Math.max(b, d) > y;
  });
}
function runs(bits: boolean[], gap: number) {
  const sections: number[][] = [];
  for (let i = 0; i < bits.length; i++)
    if (bits[i]) {
      const prev = sections.at(-1);
      if (prev && i - prev[1] <= gap + 1) prev[1] = i;
      else sections.push([i, i]);
    }
  return sections;
}
export function details(
  plan: Plan,
  data: Uint8Array,
  w: number,
  left: number,
  top: number,
  dx: number,
  dy: number,
) {
  const px = dx / plan.width,
    py = dy / plan.depth;
  const ink = (x: number, y: number) =>
    data[Math.round(y + top) * w + Math.round(x + left)] < 162;
  plan.stair = stairs(plan, ink, px, py);
  // Test gaps between collinear fragments for a swing arc too.
  const fragments = plan.walls.slice();
  for (const [x, y, u, v, t] of fragments) {
    const horizontal = y === v;
    for (const [a, b, c, d] of fragments) {
      if (horizontal !== (b === d)) continue;
      const gap = horizontal ? a - u : b - v;
      if (
        gap < 0.57 ||
        gap > 1.2 ||
        Math.abs(horizontal ? b - v : a - u) > t * 0.6
      )
        continue;
      plan.walls.push(horizontal ? [u, v, a, v, t] : [u, v, u, b, t]);
    }
  }
  for (const wall of plan.walls) {
    const [x, y, u, v, t] = wall,
      h = y === v,
      len = u - x + v - y,
      s = h ? px : py,
      n = Math.round(len * s),
      r = Math.round((t * (h ? py : px)) / 2);
    if (n < 20 || r < 2) continue;
    const hit = (k: number, d: number) =>
      ink(x * px + (h ? k : d), y * py + (h ? d : k));
    const mid = [],
      jamb = [],
      dense = [];
    const inner = Array.from({ length: 2 * r - 1 }, (_, i) => i - r + 1).filter(
      (d) => {
        let dark = 0;
        for (let k = 0; k < n; k++) if (hit(k, d)) dark++;
        return dark < n * 0.89;
      },
    );
    for (let k = 0; k < n; k++) {
      let count = 0,
        center = false;
      for (let d = -r; d <= r; d++)
        if (hit(k, d)) {
          count++;
          if (inner.includes(d)) center = true;
        }
      mid.push(center);
      jamb.push(count >= 2 * r);
      dense.push(count >= 2 * r - 1);
    }
    const bars = runs(jamb, 2).map(([a, b]) => Math.round((a + b) / 2));
    const openings: Opening[] = [];
    const add = (type: Opening[0], a: number, b: number) => {
      const start = round(Math.max(0.005, a / s)),
        end = round(Math.min(len - 0.005, b / s));
      if (
        end - start < 0.32 ||
        end - start > 6 ||
        openings.some(([, k, d]) => start < k + d + 0.035 && end > k - 0.035)
      )
        return;
      openings.push([type, start, round(end - start)]);
    };
    // A door symbol has a straight leaf and a circular quadrant around the hinge.
    const candidates = [0, n, ...bars];
    const near = (a: number, b: number) => {
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++)
          if (hit(Math.round(a) + i, Math.round(b) + j)) return true;
      return false;
    };
    for (const base of candidates.slice(0, 60)) {
      for (const dir of [-1, 1])
        for (const side of [-1, 1]) {
          if (base + dir * s * 0.52 < 0 || base + dir * s * 0.52 > n) continue;
          let score = 0,
            best = 0;
          for (let shift = -2 * r; shift <= 2 * r; shift += 2)
            for (
              let radius = Math.round(s * 0.62);
              radius <= Math.min(n, 1.25 * s);
              radius += 2
            ) {
              if (base + dir * radius < -3 || base + dir * radius > n + 3)
                continue;
              let arc = 0,
                leaf = 0,
                noise = 0;
              for (let i = 1; i <= 16; i++) {
                const angle = (i * Math.PI) / 34;
                const on = (k: number) =>
                  near(
                    base + dir * k * Math.cos(angle),
                    shift + side * k * Math.sin(angle),
                  );
                if (on(radius)) arc++;
                if (on(radius - 6)) noise++;
                if (near(base, shift + (side * radius * i) / 17)) leaf++;
              }
              if (
                arc >= 13 &&
                noise <= 5 &&
                (leaf >= 7 || arc >= 15) &&
                arc + leaf > score
              ) {
                score = arc + leaf;
                best = radius;
              }
            }
          if (
            best &&
            (!isEdge(plan, wall) ||
              mid
                .slice(
                  Math.min(base, base + dir * best),
                  Math.max(base, base + dir * best),
                )
                .filter(Boolean).length <
                best * 0.25)
          )
            add(
              "door",
              Math.min(base, base + dir * best),
              Math.max(base, base + dir * best),
            );
        }
    }
    if (isEdge(plan, wall)) {
      // A wide overhead door is usually drawn as a box protruding past two jambs.
      for (const side of [-1, 1]) {
        const rail = mid.map(
          (_, k) => hit(k, side * 2 * r) || hit(k, side * (2 * r + 1)),
        );
        for (const [a, b] of runs(rail, 2)) {
          if (b - a < 2.2 * s || b - a > 5.5 * s) continue;
          if (
            bars.some((k) => Math.abs(a - k) < 5) &&
            bars.some((k) => Math.abs(b - k) < 5)
          )
            add("garage", a, b);
        }
      }
      for (const [a, b] of runs(mid, 3)) {
        if (b - a < s * 0.34 || b - a > s * 4.5) continue;
        const frac = mid.slice(a, b + 1).filter(Boolean).length / (b - a + 1);
        if (
          frac > 0.78 &&
          bars.some((k) => Math.abs(a - k) <= 6 || Math.abs(b - k) <= 6)
        )
          add(
            dense.slice(a, b).filter(Boolean).length > (b - a) * 0.19
              ? "slider"
              : "window",
            a,
            b,
          );
      }
    }
    wall.push(...openings.sort((a, b) => a[1] - b[1]));
  }
  plan.walls = plan.walls.filter(
    (l, i) => i < fragments.length || l.length > 5,
  );
  return plan;
}
