# Planform · Floor Plan to 3D

纯前端多层户型 Demo。使用 Node 24 在此目录运行 `npm ci` 和 `npm run dev`。生产构建运行 `npm run build`，再用 `npm run preview` 打开 http://127.0.0.1:4173/floorplan-3d-demo/ 。服务器只提供静态文件。

## 使用

- 首次上传可多选 PNG、JPEG 或 WebP。第一张为一层，第二张为二层，按浏览器提供的文件顺序排列。可用“前移”“后移”修正顺序，“添加楼层”继续追加，“重新上传”替换整组。点击“仅看本层”后，用楼层选择器查看各层。
- 调整当前层墙高后点击 Generate 3D。左键旋转、右键平移、滚轮缩放。Download GLB 始终导出整栋建筑，包含首层木地板、上层和楼梯灰色地毯纹理。多层 JSON 以 floors 数组记录楼层，按数组顺序重建。可选 stair 字段以米记录 x、y、width、depth，以 axis 和 steps 表示直梯轴向及踏步数。
- 适用于白底深色、已摆正的正交图纸。首次解析按需加载约 13 MB OpenCV.js。本地数字模板识别图纸外侧居中的 4 至 5 位毫米总尺寸，优先用横纵比交叉验证，也可用重复总宽推算进深。无法验证时按 10 米估算，并在页面标注。图纸无需手填总宽。
- 双线墙模式按墙内线条、门扇圆弧、等间距踏步推断窗、门和一处楼梯。粗实线矩形模式仅估算墙和地板。楼梯简化为直梯，不推断转角、栏杆或实际步高。相邻楼层优先按楼梯对齐，否则对齐左下角。图框、家具、倾斜图纸、非毫米标注可能导致误判。请使用“查看墙线”核对，必要时导出 JSON 校正。图片和户型数据只在浏览器本地处理，避免把私人文件放入项目目录。

## JSON 格式

见 [example.json](example.json)。width、depth、height 为宽、进深和墙高，单位米。原点在左上，向右为 x 正向，向下为 y 正向。walls 的每一项为 `[x1,y1,x2,y2,墙厚,...洞口]`，中心线从左向右或从上向下。每个洞口按起点距离递增排列，格式为 `["door",距离,净洞宽]` 或 `["window",距离,净洞宽]`。例如 `[0,0,10,0,0.18,["window",2,1.8]]` 在上墙距左端 2 米处开 1.8 米窗。窗台 0.85 米，洞顶 2.15 米。模型通过分段墙体留出真实洞口。门扇按固定朝向开启，不检查碰撞。

可选 outline 为按轮廓顺序排列的平面顶点数组，每个点用 [x,y] 表示。请使用无自交多边形。提供轮廓时，墙端止于给定坐标，面积按楼板外轮廓计算。扩展洞口类型 slider、garage 和 fold 分别代表简化推拉门、车库门和折叠门。先上传图片再导入 JSON 可以保留左侧图片作对照，用户需自行确认两者对应。

## 验证

生产预览启动后，在另一个终端运行 `npx playwright install chromium` 和 `npm test`。已有 Edge 的 Windows 环境可改用 PowerShell 的 `$env:CHANNEL='msedge'` 后执行 `npm test`。测试只使用程序绘制的图片，验证示例、调整墙高、视角切换、GLB 内容、五段墙识别、空白图拒绝、JSON 回读和浏览器错误。

## GitHub Pages

1. 确认同意公开源码及 GPL 条款，用 GitHub 创建空的公开仓库 floorplan-3d-demo。账号需要仓库创建、代码和工作流写入权限，以及管理 Pages 的权限。
2. 在此目录初始化 Git 并仅提交 Demo。检查 git status，确认包含 sculta.zip、package-lock.json 和 .github/workflows/deploy.yml，排除私人文件。将 main 推送至该仓库。
3. 在 Settings → Pages → Build and deployment 将 Source 选为 GitHub Actions。打开 Actions → Deploy Pages → Run workflow。之后推送 main 自动构建，使用 GitHub 自带的短期令牌。若首次运行时 Pages 尚未配置，请重新运行。
4. 访问 https://用户名.github.io/floorplan-3d-demo/ 。仓库改名时同步修改 vite.config.ts 和测试 URL。构建产物仅发布 dist，WASM 和 OpenCV 通过 Vite 的 URL 导入加载，GLB 在浏览器中生成。

## 分发

本 Demo 按 GPL-3.0-or-later 提供，见 LICENSE。Sculta © wrong-nebula，使用原始 npm 0.4.7 的 edge 接口和 WASM。sculta.zip 是上游对应版本的源代码归档，包含 Rust 源码和构建文件。保留该归档以及 notices.mjs 生成的源码和第三方许可证页面。更新 Sculta 时需同步更新源码归档和版本说明。

[Sculta 浏览器集成](https://github.com/wrong-nebula/sculta/blob/v0.4.7/docs/how-to/embed-wasm-js.md) · [GPLv3](https://www.gnu.org/licenses/gpl-3.0.html#section6)
