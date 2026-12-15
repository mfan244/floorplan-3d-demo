import { chromium } from "playwright";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
const browser = await chromium.launch({
  channel: process.env.CHANNEL || undefined,
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (e) => {
    if (e.type() === "error") errors.push(e.text());
  });
  page.on("response", (r) => {
    if (r.status() >= 400) errors.push(r.url());
  });
  await page.goto(
    process.env.URL || "http://127.0.0.1:4173/floorplan-3d-demo/",
  );
  const download = page.getByText("Download GLB"),
    generate = page.getByRole("button", { name: "Generate 3D" });
  async function save(button) {
    const event = page.waitForEvent("download");
    await button.click();
    return fs.readFile(await (await event).path());
  }
  function inspect(b) {
    assert.equal(b.toString("ascii", 0, 4), "glTF");
    assert.equal(b.readUInt32LE(8), b.length);
    const gltf = JSON.parse(b.toString("utf8", 20, 20 + b.readUInt32LE(12)));
    console.log(b.length, gltf.nodes.length);
    return gltf;
  }
  const sample = inspect(await save(download));
  for (const part of ["Wall", "Glass", "Door", "Oak"])
    assert(sample.nodes.some((n) => n.name.startsWith(part)));
  await page.getByText("俯视图").click();
  await page.getByText("等轴测").click();
  await page.getByLabel("升高").click();
  assert(await download.isDisabled());
  await generate.click();
  const raised = inspect(await save(download));
  assert.notDeepEqual(raised.accessors, sample.accessors);
  const img = page.locator("input[type=file]").first();
  async function upload(blank) {
    const data = await page.evaluate((empty) => {
      const c = document.createElement("canvas");
      c.width = 900;
      c.height = 640;
      const ctx = c.getContext("2d");
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, 900, 640);
      if (!empty) {
        ctx.lineWidth = 14;
        ctx.strokeRect(50, 50, 800, 540);
        ctx.fillStyle = "black";
        ctx.fillRect(380, 50, 12, 540);
      }
      return c.toDataURL().split(",")[1];
    }, blank);
    await img.setInputFiles({
      name: "test.png",
      mimeType: "image/png",
      buffer: Buffer.from(data, "base64"),
    });
    await page
      .locator('strong, [role=status]:not(:has-text("正在"))')
      .first()
      .waitFor();
    console.log(await page.locator(".stage").innerText());
  }
  await upload(false);
  assert(await download.isEnabled());
  const plan = await save(page.getByText("导出 JSON"));
  assert.equal(JSON.parse(plan).walls.length, 5);
  assert.equal(inspect(await save(download)).nodes.length, 6);
  await upload(true);
  assert(await download.isDisabled());
  const drawing = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 900;
    canvas.height = 700;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, 900, 700);
    ctx.lineWidth = 2;
    for (const inset of [0, 7]) {
      ctx.beginPath();
      ctx.moveTo(120 + inset, 100 + inset);
      ctx.lineTo(780 - inset, 100 + inset);
      ctx.lineTo(780 - inset, 600 - inset);
      ctx.lineTo(400 + inset, 600 - inset);
      ctx.lineTo(400 + inset, 390 - inset);
      ctx.lineTo(120 + inset, 390 - inset);
      ctx.closePath();
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(40, 60);
    ctx.lineTo(860, 60);
    ctx.stroke();
    ctx.fillStyle = "black";
    ctx.fillText("6600", 450, 50);
    return canvas.toDataURL().split(",")[1];
  });
  await img.setInputFiles({
    name: "drawing.png",
    mimeType: "image/png",
    buffer: Buffer.from(drawing, "base64"),
  });
  await page.getByText("查看墙线").click();
  const traced = JSON.parse(await save(page.getByText("导出 JSON")));
  assert.equal(traced.outline.length, 6);
  assert.equal(traced.walls.length, 6);
  assert(await download.isEnabled());
  const image = (name) => ({
    name,
    mimeType: "image/png",
    buffer: Buffer.from(drawing, "base64"),
  });
  await img.setInputFiles([image("ground.png"), image("upper.png")]);
  await page.getByText("仅看本层").click();
  const selector = page.getByLabel("选择楼层");
  await selector.selectOption("1");
  await page.getByText("前移").click();
  await page.locator("strong").waitFor();
  assert.match(
    await selector.locator("option").first().innerText(),
    /upper.png/,
  );
  const chooser = page.waitForEvent("filechooser");
  await page.getByText("添加楼层").click();
  await (await chooser).setFiles(image("third.png"));
  await page.locator("strong").waitFor();
  assert.equal(await selector.locator("option").count(), 3);
  const stacked = inspect(await save(download));
  assert.equal(stacked.images.length, 2);
  for (const i of [1, 2, 3]) {
    const floor = stacked.nodes.find((n) => n.name === "Floor_L" + i);
    const primitive = stacked.meshes[floor.mesh].primitives[0];
    assert.equal(
      stacked.materials[primitive.material].name,
      i === 1 ? "Oak" : "Carpet",
    );
    assert(Number.isInteger(primitive.attributes.TEXCOORD_0));
  }
  const floors = await save(page.getByText("导出 JSON"));
  assert.equal(JSON.parse(floors).floors.length, 3);
  await page.getByText("移除").click();
  await page.locator("strong").waitFor();
  assert.equal(await selector.locator("option").count(), 2);
  await page.locator("input[type=file]").last().setInputFiles({
    name: "stack.json",
    mimeType: "application/json",
    buffer: floors,
  });
  await page.locator("strong").waitFor();
  assert.equal(await selector.locator("option").count(), 3);
  await page.locator("input[type=file]").last().setInputFiles({
    name: "custom.json",
    mimeType: "application/json",
    buffer: plan,
  });
  inspect(await save(download));
  await page.getByText("Load Example").click();
  await page.locator("strong").waitFor();
  await page.screenshot({ path: "check.png" });
  assert.deepEqual(errors, []);
  console.log("PASS");
} finally {
  await browser.close();
}
