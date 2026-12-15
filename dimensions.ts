// Read centred millimetre labels on outer dimension strings. No remote OCR.
type Pixel = (x: number, y: number) => boolean;
type Box = { x: number; y: number; w: number; h: number };
function glyph(get: Pixel, { x, y, w, h }: Box) {
  const values = [];
  for (let j = 0; j < 16; j++)
    for (let i = 0; i < 10; i++) {
      let sum = 0;
      for (let a = 0; a < 3; a++)
        for (let b = 0; b < 3; b++)
          if (
            get(
              x + Math.floor((w * (i + (a + 0.5) / 3)) / 10),
              y + Math.floor((h * (j + (b + 0.5) / 3)) / 16),
            )
          )
            sum++;
      values.push(sum / 9);
    }
  return values;
}
function templates() {
  const c = document.createElement("canvas");
  c.width = 60;
  c.height = 60;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  const list = [];
  for (const font of ["Arial", "Segoe UI", "sans-serif"])
    for (const size of [18, 26, 42])
      for (let n = 0; n <= 9; n++) {
        ctx.clearRect(0, 0, 60, 60);
        ctx.font = size + "px " + font;
        ctx.fillText(String(n), 5, 47);
        const data = ctx.getImageData(0, 0, 60, 60).data;
        const get = (x: number, y: number) => data[4 * (y * 60 + x) + 3] > 100;
        let x = 60,
          y = 60,
          u = 0,
          v = 0;
        for (let j = 0; j < 60; j++)
          for (let i = 0; i < 60; i++)
            if (get(i, j)) {
              x = Math.min(x, i);
              y = Math.min(y, j);
              u = Math.max(u, i);
              v = Math.max(v, j);
            }
        list.push({ n, g: glyph(get, { x, y, w: u - x + 1, h: v - y + 1 }) });
      }
  return list;
}
let digits: ReturnType<typeof templates>;
function labels(
  get: Pixel,
  w: number,
  h: number,
  start: number,
  span: number,
  top: number,
  end: number,
) {
  const mid = Math.round(start + span / 2),
    pad = Math.round(Math.min(span * 0.19, 110));
  const groups: Box[] = [];
  const x0 = Math.max(0, mid - pad),
    x1 = Math.min(w, mid + pad);
  const seen = new Uint8Array(w * h);
  for (let j = 0; j < h; j++) {
    if (j >= top && j <= end) continue;
    for (let i = x0; i < x1; i++) {
      if (seen[j * w + i] || !get(i, j)) continue;
      let x = i,
        y = j,
        u = i,
        v = j;
      const q = [j * w + i];
      seen[q[0]] = 1;
      for (let k = 0; k < q.length; k++) {
        const a = q[k] % w,
          b = Math.floor(q[k] / w);
        x = Math.min(x, a);
        u = Math.max(u, a);
        v = Math.max(v, b);
        for (const s of [q[k] - 1, q[k] + 1, q[k] - w, q[k] + w]) {
          if (
            s < 0 ||
            s >= w * h ||
            seen[s] ||
            s % w < x0 ||
            s % w >= x1 ||
            !get(s % w, Math.floor(s / w))
          )
            continue;
          seen[s] = 1;
          q.push(s);
        }
      }
      const height = v - y + 1;
      if (height >= 8 && height <= 50 && u - x >= 2 && u - x <= height * 4)
        groups.push({ x, y, w: u - x + 1, h: height });
    }
  }
  const results: { value: number; score: number }[] = [];
  if (groups.length > 450) return results;
  for (const first of groups) {
    if (first.x >= mid) continue;
    const row = groups
      .filter(
        (r) =>
          r.x >= first.x &&
          Math.abs(r.y - first.y) <= 2 &&
          Math.abs(r.h - first.h) <= 3,
      )
      .sort((a, b) => a.x - b.x);
    const cells: Box[] = [];
    for (const r of row) {
      if (
        cells.length &&
        r.x - cells.at(-1)!.x - cells.at(-1)!.w > first.h * 0.4
      )
        break;
      const count = Math.max(1, Math.round(r.w / (r.h * 0.62)));
      for (let i = 0; i < count; i++) {
        const a = Math.round((r.w * i) / count),
          b = Math.round((r.w * (i + 1)) / count);
        cells.push({ ...r, x: r.x + a, w: b - a });
      }
    }
    const last = cells.at(-1)!;
    const offset = Math.abs((last.x + last.w + first.x) / 2 - mid);
    if (cells.length < 4 || cells.length > 5 || offset > first.h * 0.55)
      continue;
    let value = 0,
      score = 0;
    for (const cell of cells) {
      const g = glyph(get, cell);
      let best = Infinity,
        n = 0;
      for (const ref of digits) {
        let diff = 0;
        for (let k = 0; k < g.length; k++) diff += (ref.g[k] - g[k]) ** 2;
        if (diff < best) {
          best = diff;
          n = ref.n;
        }
      }
      if (n === 5 || n === 3) {
        let balance = 0;
        for (let y = 3; y <= 5; y++)
          for (let x = 0; x < 4; x++)
            balance += g[y * 10 + x] - g[y * 10 + 9 - x];
        if (Math.abs(balance) > 1) n = balance > 0 ? 5 : 3;
      }
      value = value * 10 + n;
      score += best / 160;
    }
    score /= cells.length;
    if (value >= 1000 && score < 0.21)
      results.push({ value, score: score + (offset / first.h) * 0.08 });
  }
  return results.sort((a, b) => a.score - b.score);
}
export function dimensions(
  data: Uint8Array,
  w: number,
  h: number,
  left: number,
  top: number,
  dx: number,
  dy: number,
) {
  digits ??= templates();
  const widths = labels(
    (x, y) => data[x + y * w] < 133,
    w,
    h,
    left,
    dx,
    top,
    top + dy,
  );
  const depths = labels(
    (x, y) => data[y + (h - 1 - x) * w] < 133,
    h,
    w,
    h - top - dy,
    dy,
    left,
    left + dx,
  );
  let best = Infinity,
    match;
  for (const a of widths)
    for (const b of depths) {
      const error = Math.abs((a.value * dy) / (b.value * dx) - 1);
      const score = a.score + b.score + error * 3;
      if (error < 0.035 && score < best) {
        best = score;
        match = {
          width: a.value / 1000,
          depth: b.value / 1000,
          scale: "dimensions" as const,
        };
      }
    }
  if (match) return match;
  const repeated = widths.find(
    (a) => widths.filter((b) => b.value === a.value).length >= 2,
  );
  if (repeated)
    return { width: repeated.value / 1000, scale: "width" as const };
  return undefined;
}
