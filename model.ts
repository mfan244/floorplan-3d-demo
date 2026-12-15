import { loadSculta } from "sculta-3d/edge";
import { finishGLB } from "./finishes";
import url from "sculta-3d/sculta.wasm?url";
export type Opening = [
  "window" | "door" | "garage" | "fold" | "slider",
  number,
  number,
];
export type Wall = [number, number, number, number, number, ...Opening[]];
export type Stair = {
  x: number;
  y: number;
  width: number;
  depth: number;
  axis: "x" | "y";
  steps: number;
};
export type Plan = {
  stair?: Stair;
  scale?: "dimensions" | "width" | "estimate";
  width: number;
  depth: number;
  height: number;
  walls: Wall[];
  outline?: [number, number][];
};

export function area(p: Plan) {
  const ring = p.outline;
  if (!ring) return p.width * p.depth;
  return (
    Math.abs(
      ring.reduce((sum, [x, y], i) => {
        const [a, b] = ring[(i + 1) % ring.length];
        return sum + x * b - y * a;
      }, 0),
    ) / 2
  );
}

export function validate(p: Plan) {
  const range = (x: number, a: number, b: number) =>
    Number.isFinite(x) && x >= a && x <= b;
  function check(ok: boolean) {
    if (!ok) throw Error("请检查 JSON 中的尺寸、水平或垂直墙线及洞口范围。");
  }
  check(
    range(p.width, 1, 100) &&
      range(p.depth, 1, 100) &&
      range(p.height, 2.4, 5) &&
      Array.isArray(p.walls) &&
      p.walls.length > 0 &&
      p.walls.length <= 100,
  );
  if (p.outline !== undefined) {
    check(
      Array.isArray(p.outline) &&
        p.outline.length >= 3 &&
        p.outline.length <= 100,
    );
    for (const point of p.outline)
      check(
        Array.isArray(point) &&
          point.length === 2 &&
          range(point[0], 0, p.width) &&
          range(point[1], 0, p.depth),
      );
    check(area(p) > 0.1);
  }
  let count = 0;
  if (p.stair) {
    const { x, y, width, depth, steps, axis } = p.stair;
    check(
      range(x, 0, p.width) &&
        range(y, 0, p.depth) &&
        range(width, 0.3, p.width - x + 0.001) &&
        range(depth, 0.3, p.depth - y + 0.001) &&
        Number.isInteger(steps) &&
        range(steps, 3, 60) &&
        (axis === "x" || axis === "y"),
    );
  }
  for (const wall of p.walls) {
    check(Array.isArray(wall));
    const [x, y, u, v, t, ...holes] = wall;
    check(
      range(x, 0, p.width) &&
        range(y, 0, p.depth) &&
        range(u, x, p.width) &&
        range(v, y, p.depth) &&
        (x === u || y === v) &&
        u - x + v - y > 0.01 &&
        range(t, 0.03, 1),
    );
    let end = 0;
    for (const h of holes) {
      check(
        Array.isArray(h) &&
          h.length === 3 &&
          ["window", "door", "slider", "garage", "fold"].includes(h[0]) &&
          range(h[1], end, u - x + v - y) &&
          range(h[2], 0.3, 10) &&
          h[1] + h[2] <= u - x + v - y &&
          ++count <= 60,
      );
      end = h[1] + h[2];
    }
  }
  return p;
}

let engine: ReturnType<typeof loadSculta> | undefined;
export async function generate(input: Plan | Plan[]) {
  const floors = Array.isArray(input) ? input : [input];
  floors.forEach(validate);
  const code = ['units("m")'];
  let ox = 0,
    oy = 0,
    base = 0;
  const carpet = "0.46,0.48,0.51";
  for (const [level, p] of floors.entries()) {
    const below = floors[level - 1];
    const incoming = below?.stair;
    const stair = p.stair;
    const prevX = ox,
      prevY = oy;
    if (below) {
      base += below.height + 0.12;
      if (stair && incoming && stair.axis === incoming.axis) {
        ox += incoming.x - stair.x;
        oy += incoming.y + incoming.depth - stair.y - stair.depth;
      } else oy += below.depth - p.depth;
    }
    const suffix = "_L" + (level + 1);
    const finish = level ? "Carpet" : "Oak";
    const color = level ? carpet : "0.81,0.59,0.36";
    function box(
      name: string,
      x: number,
      y: number,
      w: number,
      d: number,
      z: number,
      h: number,
      color: string,
    ) {
      if (w < 0.001 || d < 0.001 || h < 0.001) return;
      const nums = (...a: number[]) => a.map((n) => n.toFixed(5)).join(",");
      code.push(
        name +
          code.length +
          suffix +
          " = box(" +
          nums(w, d, h) +
          ", at=(" +
          nums(x + ox, -y - oy, 0) +
          "), z0=" +
          nums(z + base) +
          ') | mat("' +
          name +
          '", color=(' +
          color +
          ")" +
          (name === "Glass" ? ", alpha=0.32" : "") +
          ")",
      );
    }
    if (p.outline || incoming) {
      const points = (
        p.outline ?? [
          [0, 0],
          [p.width, 0],
          [p.width, p.depth],
          [0, p.depth],
        ]
      ).map(
        ([x, y]) =>
          "(" + (x + ox).toFixed(5) + "," + (-y - oy).toFixed(5) + ")",
      );
      let cut = "";
      if (incoming) {
        const { x, y, width, depth } = incoming;
        cut =
          " | cut(box(" +
          [width, depth, 0.4].join(",") +
          ", at=(" +
          [
            (x + prevX + width / 2).toFixed(5),
            (-y - prevY - depth / 2).toFixed(5),
            0,
          ].join(",") +
          "), z0=" +
          (base - 0.25).toFixed(5) +
          "))";
      }
      code.push(
        "Floor" +
          suffix +
          " = extrude2d([" +
          points.join(",") +
          "], " +
          (base - 0.12).toFixed(5) +
          ", " +
          base.toFixed(5) +
          ")" +
          cut +
          ' | mat("' +
          finish +
          '", color=(' +
          color +
          "))",
      );
    } else
      box(
        finish,
        p.width / 2,
        p.depth / 2,
        p.width,
        p.depth,
        -0.12,
        0.12,
        color,
      );
    if (stair && (!incoming || level < floors.length - 1)) {
      const { x, y, width, depth, axis, steps } = stair;
      const vertical = axis === "y";
      for (let i = 0; i < steps; i++) {
        const f = (i + 0.5) / steps;
        box(
          "Stair",
          x + width * (vertical ? 0.5 : 1 - f),
          y + depth * (vertical ? 1 - f : 0.5),
          vertical ? width : width / steps,
          vertical ? depth / steps : depth,
          0,
          ((p.height + 0.12) * (i + 1)) / steps,
          carpet,
        );
      }
    }
    for (const [x, y, u, v, t, ...holes] of p.walls) {
      const horizontal = y === v;
      function part(
        a: number,
        b: number,
        z: number,
        top: number,
        name = "Wall",
        thick = t,
        color = "0.97,0.97,0.95",
      ) {
        const c = (a + b) / 2;
        box(
          name,
          horizontal ? x + c : x,
          horizontal ? y : y + c,
          horizontal ? b - a : thick,
          horizontal ? thick : b - a,
          z,
          top - z,
          color,
        );
      }
      let start = p.outline ? 0 : -t / 2;
      for (const [type, a, w] of holes) {
        const b = a + w,
          win = type === "window",
          sill = win ? 0.85 : 0,
          top = type === "garage" ? 2.4 : 2.15;
        part(start, a, 0, p.height);
        part(a, b, 0, sill);
        part(a, b, top, p.height);
        const frame = (l: number, r: number, z: number, h: number) =>
          part(l, r, z, h, "Frame", t * 0.85, "0.20,0.26,0.28");
        frame(a, a + 0.04, sill, top);
        frame(b - 0.04, b, sill, top);
        frame(a + 0.04, b - 0.04, top - 0.04, top);
        if (win) {
          frame(a + 0.04, b - 0.04, sill, sill + 0.04);
          frame(a + w / 2 - 0.02, a + w / 2 + 0.02, sill, top);
          part(
            a + 0.04,
            b - 0.04,
            sill + 0.04,
            top - 0.04,
            "Glass",
            0.012,
            "0.39,0.74,0.81",
          );
        } else if (type === "slider") {
          part(
            a + 0.04,
            a + w / 2,
            0,
            top - 0.04,
            "Glass",
            0.025,
            "0.39,0.74,0.81",
          );
          frame(a + w / 2 - 0.02, a + w / 2 + 0.02, 0, top);
        } else if (type === "garage" || type === "fold") {
          part(
            a + 0.04,
            b - 0.04,
            0,
            top - 0.04,
            "Door",
            0.04,
            "0.68,0.62,0.55",
          );
        } else {
          // Open door leaf, perpendicular to the wall
          box(
            "Door",
            horizontal
              ? x + a + 0.06
              : x + ((x > p.width - t ? -1 : 1) * w) / 2,
            horizontal
              ? y + ((y > p.depth - t ? -1 : 1) * w) / 2
              : y + a + 0.06,
            horizontal ? 0.04 : w - 0.08,
            horizontal ? w - 0.08 : 0.04,
            0,
            2.1,
            "0.58,0.34,0.18",
          );
        }
        start = b;
      }
      part(start, u - x + v - y + (p.outline ? 0 : t / 2), 0, p.height);
    }
  }
  const session = (await (engine ??= loadSculta(fetch(url)))).createSession();
  try {
    session.eval(code.join("\n"), { strict: true });
    return finishGLB(new Uint8Array(session.exportSceneBytes("glb")).buffer);
  } finally {
    session.free();
  }
}
