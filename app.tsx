import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Box,
  Layers,
  Scan,
  Download,
  FileJson,
  Upload,
  Rotate3d,
  Mouse,
  Move,
  LockKeyhole,
  FolderOpen,
  ArrowRight,
  Minus,
  Plus,
} from "lucide-react";
import { area, generate, validate, type Plan } from "./model";
import example from "./example.json";
import { viewer } from "./viewer";
import { recognize } from "./recognize";
import "./style.css";
const sample = example as unknown as Plan;
function Drawing({ p }: { p: Plan }) {
  const { width: w, depth: d } = p;
  return (
    <svg width="100%" height="100%" viewBox={[-1, -1, w + 2, d + 2].join(" ")}>
      {p.outline ? (
        <polygon points={p.outline.join(" ")} fill="white" />
      ) : (
        <rect width={w} height={d} fill="white" />
      )}
      {p.walls.map(([x, y, u, v, t, ...holes], i) => (
        <g
          key={i}
          transform={
            "translate(" + x + " " + y + ") rotate(" + (v === y ? 0 : 90) + ")"
          }
        >
          <path
            d={"M0 0H" + (u - x + v - y)}
            stroke="#26333c"
            strokeWidth={t}
            strokeLinecap="square"
          />
          {holes.map(([kind, a, b], j) => (
            <g
              key={j}
              transform={
                "translate(" + a + " 0) scale(1 " + (y === d ? -1 : 1) + ")"
              }
            >
              <rect width={b} height={t + 0.02} y={-t / 2} fill="white" />
              {kind === "door" ? (
                <path
                  d={"M0 0V" + b + " A" + b + " " + b + " 0 0 0 " + b + " 0"}
                  stroke="#53636b"
                  strokeWidth=".035"
                  fill="none"
                />
              ) : (
                <rect
                  width={b}
                  y="-.045"
                  height=".09"
                  fill="#b9e1df"
                  stroke="#347977"
                  strokeWidth=".026"
                />
              )}
            </g>
          ))}
        </g>
      ))}
      {p.stair && (
        <g stroke="#596773" strokeWidth=".026">
          <rect
            {...{
              x: p.stair.x,
              y: p.stair.y,
              width: p.stair.width,
              height: p.stair.depth,
            }}
            fill="#e0e5e9"
          />
          {Array.from({ length: p.stair.steps - 1 }, (_, i) => {
            const { x, y, width, depth, steps, axis } = p.stair!;
            const a = (i + 1) / steps;
            return (
              <path
                key={i}
                d={
                  axis === "y"
                    ? "M" + x + " " + (y + depth * a) + "h" + width
                    : "M" + (x + width * a) + " " + y + "v" + depth
                }
              />
            );
          })}
        </g>
      )}
      <g fontSize=".32" fill="#637582" textAnchor="middle">
        <text x={w / 2} y={-0.4}>
          {w} m
        </text>
        <text transform={"translate(-.4 " + d / 2 + ") rotate(-90)"}>
          {d} m
        </text>
      </g>
    </svg>
  );
}
function save(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.download = name;
  a.href = URL.createObjectURL(blob);
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
function App() {
  const host = useRef<HTMLDivElement>(null),
    v = useRef<ReturnType<typeof viewer> | null>(null);
  const input = useRef<HTMLInputElement>(null),
    json = useRef<HTMLInputElement>(null);

  type Level = { plan: Plan; src: string; name: string };
  const exampleLevel = {
    plan: sample,
    src: "",
    name: "Courtyard 01 · 示例户型",
  };
  const [levels, setLevels] = useState<Level[]>([exampleLevel]);
  const [index, select] = useState(0),
    [solo, isolate] = useState(false);
  const { plan, src, name } = levels[index] ?? exampleLevel;
  const [height, H] = useState(2.8),
    [glb, G] = useState<Blob>(),
    [busy, B] = useState(false),
    [error, E] = useState(""),
    [progress, report] = useState("");
  const [top, T] = useState(false),
    [drawing, showDrawing] = useState(false);
  const append = useRef(false);
  const urls = useRef(new Set<string>());
  useEffect(() => {
    try {
      v.current = viewer(host.current!);
      build(levels);
    } catch {
      E("请启用 WebGL 2 后重新打开页面。");
    }
    return () => {
      v.current?.dispose();
      for (const url of urls.current) URL.revokeObjectURL(url);
    };
  }, []);
  function reset() {
    v.current?.clear();
    G(undefined);
    E("");
    T(false);
    isolate(false);
  }
  async function build(next: Level[], active = 0) {
    reset();
    B(true);
    report("正在生成三维模型…");
    for (const url of urls.current)
      if (!next.some((l) => l.src === url)) {
        URL.revokeObjectURL(url);
        urls.current.delete(url);
      }
    setLevels(next);
    select(active);
    try {
      const bytes = await generate(next.map((l) => l.plan));
      if (!v.current) throw Error("WebGL 不可用");
      await v.current.show(bytes);
      G(new Blob([bytes], { type: "model/gltf-binary" }));
    } catch (e) {
      E(e instanceof Error ? e.message : String(e));
    } finally {
      B(false);
    }
  }
  function load(p: Plan, label: string) {
    H(p.height);
    showDrawing(false);
    build([{ plan: p, src: "", name: label }]);
  }
  async function files(list: FileList | null, more = false) {
    if (!list?.length || busy) return;
    const batch = Array.from(list);
    const previous = more ? levels : [];
    const next = [...previous];
    showDrawing(false);
    reset();
    B(true);
    try {
      for (const f of batch) {
        report("正在识别第 " + (next.length + 1) + " 层 · " + f.name);
        if (f.size > 20e6) throw Error("单个文件不能超过 20 MB。");
        if (/\.json$/i.test(f.name)) {
          const doc = JSON.parse(await f.text());
          const plans: Plan[] = Array.isArray(doc.floors) ? doc.floors : [doc];
          if (!plans.length || plans.length > 30)
            throw Error("请检查 JSON 楼层数量");
          for (const [i, p] of plans.entries())
            next.push({
              plan: validate(p),
              src: batch.length === 1 ? levels[i]?.src || "" : "",
              name: f.name,
            });
        } else {
          if (!["image/png", "image/jpeg", "image/webp"].includes(f.type))
            throw Error("请选择 PNG、JPG、WebP 或 JSON。");
          const url = URL.createObjectURL(f);
          urls.current.add(url);
          const p = await recognize(url, 10, height);
          next.push({ plan: p, src: url, name: f.name });
        }
      }
      H(next[previous.length].plan.height);
      await build(next, previous.length);
    } catch (e) {
      for (const url of urls.current)
        if (!levels.some((l) => l.src === url)) {
          URL.revokeObjectURL(url);
          urls.current.delete(url);
        }
      E(
        "第 " +
          (next.length + 1) +
          " 层未导入。" +
          (e instanceof Error ? e.message : String(e)) +
          " 原有楼层已保留。",
      );
      B(false);
    }
  }
  function focus(i: number) {
    select(i);
    H(levels[i].plan.height);
    if (solo) v.current?.isolate(i + 1);
  }
  function move(delta: number) {
    const next = [...levels],
      j = index + delta;
    [next[index], next[j]] = [next[j], next[index]];
    build(next, j);
  }
  function remove() {
    const next = levels.filter((_, i) => i !== index);
    H(next[0].plan.height);
    build(next);
  }
  function adjust(n: number) {
    reset();
    const value = Math.min(5, Math.max(2.4, +n.toFixed(1)));
    H(value);
    setLevels(
      levels.map((l, i) =>
        i === index ? { ...l, plan: { ...l.plan, height: value } } : l,
      ),
    );
  }
  const openings = plan.walls.flatMap(
    (w) => w.slice(5) as import("./model").Opening[],
  );
  const windows = openings.filter((h) => h[0] === "window").length;
  return (
    <>
      <header>
        <b>
          <Layers />
          Planform
        </b>
        <span>Floor Plan to 3D</span>
        <small>
          <LockKeyhole />
          仅在本机处理
        </small>
        <button
          disabled={busy}
          onClick={() => load(sample, "Courtyard 01 · 示例户型")}
        >
          <FolderOpen />
          Load Example
        </button>
      </header>
      <main>
        <section>
          <h3>
            <i>01</i>二维户型图
            <button disabled={busy} onClick={() => json.current?.click()}>
              <FileJson />
              导入 JSON
            </button>
          </h3>
          <input
            hidden
            ref={input}
            type="file"
            multiple
            accept="image/png,image/jpeg,image/webp"
            onChange={(e) => {
              files(e.target.files, append.current);
              e.target.value = "";
            }}
          />
          <input
            hidden
            ref={json}
            type="file"
            accept=".json"
            onChange={(e) => {
              files(e.target.files);
              e.target.value = "";
            }}
          />

          <small>
            按上传顺序建模，第一张为一层，第二张为二层，依此类推。可多选或逐层添加。
          </small>
          {levels.length > 1 && (
            <div className="levels">
              <select
                aria-label="选择楼层"
                disabled={busy}
                value={index}
                onChange={(e) => focus(+e.target.value)}
              >
                {levels.map((l, i) => (
                  <option key={i} value={i}>
                    第 {i + 1} 层 · {l.name}
                  </option>
                ))}
              </select>
              <button disabled={busy || index === 0} onClick={() => move(-1)}>
                前移
              </button>
              <button
                disabled={busy || index === levels.length - 1}
                onClick={() => move(1)}
              >
                后移
              </button>
              <button disabled={busy} onClick={remove}>
                移除
              </button>
            </div>
          )}
          <div
            className="paper"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              files(e.dataTransfer.files);
            }}
          >
            {src && !(drawing && plan) ? (
              <img src={src} alt="上传的户型图" />
            ) : plan ? (
              <Drawing p={plan} />
            ) : null}
          </div>
          <div className="line">
            <span>{name}</span>
            {src && plan && (
              <button onClick={() => showDrawing(!drawing)}>
                {drawing ? "查看原图" : "查看墙线"}
              </button>
            )}
            <button
              disabled={!plan || busy}
              onClick={() =>
                save(
                  new Blob([
                    JSON.stringify(
                      levels.length === 1
                        ? plan
                        : { floors: levels.map((l) => l.plan) },
                      null,
                      2,
                    ),
                  ]),
                  "plan.json",
                )
              }
            >
              导出 JSON
            </button>
          </div>

          <div className="uploads">
            <button
              className="upload"
              disabled={busy}
              onClick={() => {
                append.current = false;
                input.current?.click();
              }}
            >
              <Upload />
              {src || levels.length > 1 ? "重新上传" : "上传户型图"}
            </button>
            {(src || plan !== sample) && (
              <button
                disabled={busy}
                onClick={() => {
                  append.current = true;
                  input.current?.click();
                }}
              >
                <Plus />
                添加楼层
              </button>
            )}
          </div>
          <div className="facts">
            <b>
              第 {index + 1} 层 · {index === 0 ? "木地板" : "灰色地毯"}
            </b>
            {" · "}
            {plan.width} × {plan.depth} m
            <div>
              {openings.length - windows} 道门 · {windows} 扇窗 ·{" "}
              {plan.stair ? "检测到楼梯" : "未检测到楼梯"}
            </div>
            {src && (
              <small>
                {/\.json$/i.test(name)
                  ? "模型来自导入的 JSON。"
                  : plan.scale === "dimensions"
                    ? "已读取总宽与进深。"
                    : plan.scale === "width"
                      ? "已读取总宽，进深按比例估算。"
                      : "未读到可靠尺寸，按 10 m 总宽估算。"}{" "}
                请核对门窗、楼梯与比例。
              </small>
            )}
          </div>
          <label>
            墙体高度{" "}
            <div className="step">
              <button
                aria-label="降低"
                disabled={busy}
                onClick={() => adjust(height - 0.1)}
              >
                <Minus />
              </button>
              {height.toFixed(1)} m
              <button
                aria-label="升高"
                disabled={busy}
                onClick={() => adjust(height + 0.1)}
              >
                <Plus />
              </button>
            </div>
          </label>
          <button
            className="primary"
            disabled={busy}
            onClick={() => build(levels, index)}
          >
            {busy ? "正在建模…" : "Generate 3D"}
            <ArrowRight />
          </button>
        </section>
        <section className="model">
          <h3>
            <i>02</i>三维模型
            <button
              className="dark"
              disabled={!glb}
              onClick={() => glb && save(glb, "plan.glb")}
            >
              <Download />
              Download GLB
            </button>
          </h3>
          <div className="stage">
            <div ref={host} className="host" />
            <div className="tabs">
              {levels.length > 1 && (
                <button
                  disabled={!glb}
                  className={solo ? "active" : ""}
                  onClick={() => {
                    v.current?.isolate(solo ? 0 : index + 1);
                    isolate(!solo);
                  }}
                >
                  {solo ? "显示整栋" : "仅看本层"}
                </button>
              )}
              {[false, true].map((t) => (
                <button
                  key={+t}
                  className={top === t ? "active" : ""}
                  disabled={!glb}
                  onClick={() => {
                    T(t);
                    v.current?.view(t);
                  }}
                >
                  {t ? <Scan /> : <Box />}
                  {t ? "俯视图" : "等轴测"}
                </button>
              ))}
            </div>
            {!glb && (
              <p role="status">
                {error || (busy ? progress : "点击 Generate 3D 生成模型")}
              </p>
            )}
            {glb && plan && (
              <strong>
                {levels.length > 1 &&
                  (solo
                    ? "第 " + (index + 1) + " 层 · "
                    : levels.length + " 层 · ")}
                {(solo
                  ? area(plan)
                  : levels.reduce((s, l) => s + area(l.plan), 0)
                ).toFixed(1)}{" "}
                m²　·　
                {solo
                  ? plan.walls.length
                  : levels.reduce((s, l) => s + l.plan.walls.length, 0)}{" "}
                段墙
                {src ? (/\.json$/i.test(name) ? " · JSON" : " · 估算") : ""}
              </strong>
            )}
          </div>
          <footer>
            <Rotate3d />
            左键旋转
            <Mouse />
            滚轮缩放
            <Move />
            右键平移
          </footer>
        </section>
      </main>
      <aside>
        Sculta WASM　 /　 Three.js{" "}
        <a href={import.meta.env.BASE_URL + "LICENSE"}>GPL v3+</a>{" "}
        <a href={import.meta.env.BASE_URL + "sources/"}>源码与许可</a>
      </aside>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
