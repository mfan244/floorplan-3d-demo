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
  const [plan, P] = useState<Plan | null>(sample),
    [src, S] = useState(""),
    [name, N] = useState("Courtyard 01 · 示例户型");
  const [height, H] = useState(2.8),
    [width, W] = useState(10),
    [glb, G] = useState<Blob>(),
    [busy, B] = useState(false),
    [error, E] = useState("");
  const [top, T] = useState(false);
  const [drawing, showDrawing] = useState(false);
  useEffect(() => {
    try {
      v.current = viewer(host.current!);
      build(sample);
    } catch {
      E("请启用 WebGL 2 后重新打开页面。");
    }
    return () => v.current?.dispose();
  }, []);
  useEffect(
    () => () => {
      if (src) URL.revokeObjectURL(src);
    },
    [src],
  );
  function reset() {
    v.current?.clear();
    G(undefined);
    E("");
    T(false);
  }
  async function build(p: Plan | null, image = src) {
    reset();
    B(true);
    try {
      const data = p || (await recognize(image, width, height));
      P(data);
      const bytes = await generate(data);
      if (!v.current) throw Error("WebGL 不可用");
      await v.current.show(bytes);
      G(new Blob([bytes], { type: "model/gltf-binary" }));
    } catch (e) {
      E(String(e instanceof Error ? e.message : e));
    } finally {
      B(false);
    }
  }
  function load(p: Plan, label: string, keepImage = false) {
    validate(p);
    if (!keepImage) S("");
    P(p);
    H(p.height);
    N(label);
    build(p);
  }
  async function file(f?: File) {
    if (!f || busy) return;
    showDrawing(false);
    reset();
    P(null);
    if (!/\.json$/i.test(f.name)) S("");
    N(f.name);
    if (f.size > 20e6) {
      E("请选择小于 20 MB 的文件。");
      return;
    }
    if (/\.json$/i.test(f.name)) {
      try {
        load(JSON.parse(await f.text()), f.name, true);
      } catch {
        E("JSON 无效，请按示例格式检查墙线和洞口。");
      }
    } else if (["image/png", "image/jpeg", "image/webp"].includes(f.type)) {
      const image = URL.createObjectURL(f);
      S(image);
      await build(null, image);
    } else E("请选择 PNG、JPG、WebP 或 JSON。");
  }
  function adjust(n: number) {
    reset();
    H(Math.min(5, Math.max(2.4, +n.toFixed(1))));
  }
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
            accept="image/png,image/jpeg,image/webp"
            onChange={(e) => {
              file(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <input
            hidden
            ref={json}
            type="file"
            accept=".json"
            onChange={(e) => {
              file(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <div
            className="paper"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              file(e.dataTransfer.files[0]);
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
                  new Blob([JSON.stringify({ ...plan, height }, null, 2)]),
                  "plan.json",
                )
              }
            >
              导出 JSON
            </button>
          </div>
          <button
            className="upload"
            disabled={busy}
            onClick={() => input.current?.click()}
          >
            <Upload />
            上传户型图 <small>PNG / JPG / WebP</small>
          </button>
          {src && /\.json$/i.test(name) && (
            <small>左侧图片仅作对照，模型来自导入的 JSON。</small>
          )}
          {src && !/\.json$/i.test(name) && (
            <>
              <label>
                外墙总宽 (m)
                <input
                  type="number"
                  min="1"
                  max="100"
                  value={width || ""}
                  disabled={busy}
                  onChange={(e) => {
                    reset();
                    P(null);
                    W(+e.target.value);
                  }}
                />
              </label>
              <small>
                {busy
                  ? "正在解析图纸和建模…"
                  : plan
                    ? "已自动导入 JSON 草稿。请核对墙线和总宽，门窗可能缺失。"
                    : "按图纸填写总宽后重新生成。仅支持水平和垂直墙线。"}
              </small>
            </>
          )}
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
            disabled={busy || (!src && !plan)}
            onClick={() => build(plan && { ...plan, height })}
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
                {error ||
                  (busy ? "正在生成三维模型…" : "点击 Generate 3D 生成模型")}
              </p>
            )}
            {glb && plan && (
              <strong>
                {area(plan).toFixed(1)} m²　·　
                {plan.walls.length} 段墙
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
