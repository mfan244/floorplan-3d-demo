import cvURL from "@techstark/opencv-js/dist/opencv.js?url";
import { validate, type Wall } from "./model";
import { trace } from "./trace";
import { dimensions } from "./dimensions";
let loading: Promise<any> | undefined;
function opencv() {
  return (loading ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = cvURL;
    script.onload = () => resolve((window as any).cv);
    script.onerror = () => reject(Error("OpenCV 加载失败，请刷新重试。"));
    document.head.append(script);
  }));
}
const fail = "未找到可靠的闭合外墙。请裁掉图框、摆正图纸，或导入 JSON。";
export async function recognize(src: string, width: number, height: number) {
  const img = new Image();
  img.src = src;
  await img.decode();
  if (width < 1 || width > 100) throw Error("外墙总宽应在 1 到 100 米之间。");
  const cv = await opencv();
  // Retain fine double strokes before the lower-resolution solid-wall pass.
  const fine = document.createElement("canvas");
  const ratio = Math.min(1, 1500 / Math.max(img.width, img.height));
  fine.width = Math.round(img.width * ratio);
  fine.height = Math.round(img.height * ratio);
  if (Math.min(fine.width, fine.height) < 100) throw Error(fail);
  const pen = fine.getContext("2d")!;
  pen.fillStyle = "white";
  pen.fillRect(0, 0, fine.width, fine.height);
  pen.drawImage(img, 0, 0, fine.width, fine.height);
  const pixels = cv.imread(fine),
    ink = new cv.Mat();
  try {
    cv.cvtColor(pixels, ink, cv.COLOR_RGBA2GRAY);
    const gray = ink.data.slice();
    cv.threshold(ink, ink, 180, 255, cv.THRESH_BINARY_INV);
    const draft = trace(ink.data, fine.width, fine.height, width, height, gray);
    if (draft) return validate(draft);
  } finally {
    pixels.delete();
    ink.delete();
  }
  const c = document.createElement("canvas"),
    scale = 900 / Math.max(img.width, img.height);
  const W = (c.width = Math.round(img.width * scale)),
    H = (c.height = Math.round(img.height * scale));
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, W, H);
  ctx.drawImage(img, 0, 0, W, H);
  const input = cv.imread(c),
    mask = new cv.Mat();
  try {
    cv.cvtColor(input, mask, cv.COLOR_RGBA2GRAY);
    const gray = mask.data.slice();
    cv.threshold(mask, mask, 115, 255, cv.THRESH_BINARY_INV);
    // Merge long, adjacent scanline runs into wall bands.
    const walls: Wall[] = [];
    for (const vertical of [false, true]) {
      const n = vertical ? H : W,
        m = vertical ? W : H;
      const bands: { a: number; b: number; i: number; j: number }[] = [];
      for (let i = 0; i < m; i++) {
        let a = -1;
        for (let k = 0; k <= n; k++) {
          if (k < n && mask.data[vertical ? k * W + i : i * W + k]) {
            if (a < 0) a = k;
            continue;
          }
          if (a >= 0 && k - a > n * 0.16) {
            const left = a;
            const prev = bands.find(
              (r) =>
                r.j === i && Math.abs(r.a - left) < 8 && Math.abs(r.b - k) < 8,
            );
            if (prev) prev.j++;
            else bands.push({ a, b: k, i, j: i + 1 });
          }
          a = -1;
        }
      }
      for (const { a, b, i, j } of bands) {
        const t = j - i,
          q = (i + j) / 2;
        if (t >= 4 && t <= 40)
          walls.push(vertical ? [q, a, q, b, t] : [a, q, b, q, t]);
      }
    }
    if (walls.length < 4 || walls.length > 48) throw Error(fail);
    const xs = walls.filter((w) => w[0] === w[2]).map((w) => w[0]),
      ys = walls.filter((w) => w[1] === w[3]).map((w) => w[1]);
    const x = Math.min(...xs),
      y = Math.min(...ys),
      dx = Math.max(...xs) - x,
      dy = Math.max(...ys) - y;
    if (dx < W * 0.4 || dy < H * 0.4) throw Error(fail);
    for (const side of [0, 1]) {
      if (
        !walls.some((w) => w[0] === x + side * dx && w[3] - w[1] >= dy * 0.8) ||
        !walls.some((w) => w[1] === y + side * dy && w[2] - w[0] >= dx * 0.8)
      )
        throw Error(fail);
    }
    const dims = dimensions(gray, W, H, x, y, dx, dy);
    width = dims?.width ?? width;
    const meters = (v: number) => +((v * width) / dx).toFixed(3);
    const depth = dims?.depth ?? meters(dy);
    const X = (v: number) => meters(Math.max(0, Math.min(dx, v - x))),
      Y = (v: number) =>
        +((Math.max(0, Math.min(dy, v - y)) * depth) / dy).toFixed(3);
    return validate({
      width,
      depth,
      scale: dims?.scale ?? "estimate",
      height,
      walls: walls.map(
        ([a, b, u, v, t]): Wall => [X(a), Y(b), X(u), Y(v), meters(t)],
      ),
    });
  } finally {
    input.delete();
    mask.delete();
  }
}
