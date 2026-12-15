// Embed tileable surface maps and UVs directly into Sculta's single-buffer GLB.
function surface(oak: boolean) {
  const c = document.createElement("canvas"),
    n = (c.width = c.height = 512);
  const ctx = c.getContext("2d")!,
    image = ctx.createImageData(n, n);
  let seed = 37;
  const noise = () =>
    (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296 - 0.5;
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const board = y >> 6,
        joint = (x + board * 181) % 512;
      const grain = Math.sin(
        y * 1.8 + 2 * Math.sin((x * Math.PI) / 256 + board),
      );
      const value = oak
        ? noise() * 7 +
          grain * 3 +
          Math.sin(board * 7) * 7 -
          (y % 64 < 2 || joint < 2 ? 36 : 0)
        : noise() * 64 + Math.sin((x + y) * 2) * 6;
      const base = oak ? [218, 181, 142] : [153, 155, 159];
      const i = 4 * (y * n + x);
      for (let j = 0; j < 3; j++) image.data[i + j] = base[j] + value;
      image.data[i + 3] = 255;
    }
  ctx.putImageData(image, 0, 0);
  return Uint8Array.from(
    atob(c.toDataURL("image/jpeg", 0.87).split(",")[1]),
    (s) => s.charCodeAt(0),
  );
}
const maps = new Map<boolean, Uint8Array>();
export function finishGLB(raw: ArrayBuffer) {
  const dv = new DataView(raw),
    size = dv.getUint32(12, true);
  const gl = JSON.parse(
    new TextDecoder().decode(new Uint8Array(raw, 20, size)),
  );
  const chunks: Uint8Array[] = [new Uint8Array(raw, 28 + size)];
  let cursor = chunks[0].length;
  const align = (n: number) => Math.ceil(n / 4) * 4;
  function append(b: Uint8Array) {
    const index =
      gl.bufferViews.push({
        buffer: 0,
        byteOffset: cursor,
        byteLength: b.length,
      }) - 1;
    chunks.push(b);
    cursor += align(b.length);
    return index;
  }
  gl.images = [];
  gl.textures = [];
  const textures = new Map<boolean, number>();
  for (const mesh of gl.meshes)
    for (const p of mesh.primitives) {
      const mat = gl.materials[p.material];
      if (!["Oak", "Carpet", "Stair"].includes(mat.name)) continue;
      const oak = mat.name === "Oak";
      if (!maps.has(oak)) maps.set(oak, surface(oak));
      if (!textures.has(oak)) {
        const source =
          gl.images.push({
            mimeType: "image/jpeg",
            bufferView: append(maps.get(oak)!),
          }) - 1;
        textures.set(oak, gl.textures.push({ source }) - 1);
      }
      Object.assign(mat.pbrMetallicRoughness, {
        baseColorFactor: [1, 1, 1, 1],
        baseColorTexture: { index: textures.get(oak) },
        roughnessFactor: oak ? 0.73 : 0.98,
      });
      const pos = gl.accessors[p.attributes.POSITION],
        view = gl.bufferViews[pos.bufferView];
      const uv = new Float32Array(pos.count * 2);
      for (let i = 0; i < pos.count; i++) {
        const start =
          28 +
          size +
          (view.byteOffset || 0) +
          (pos.byteOffset || 0) +
          i * (view.byteStride || 12);
        const x = dv.getFloat32(start, true),
          y = dv.getFloat32(start + 4, true),
          z = dv.getFloat32(start + 8, true);
        uv[i * 2] = (x + y) / (oak ? 2.1 : 1);
        uv[i * 2 + 1] = (z + y) / (oak ? 1.6 : 1);
      }
      p.attributes.TEXCOORD_0 =
        gl.accessors.push({
          bufferView: append(new Uint8Array(uv.buffer)),
          componentType: 5126,
          count: pos.count,
          type: "VEC2",
        }) - 1;
    }
  gl.buffers[0].byteLength = cursor;
  const json = new TextEncoder().encode(JSON.stringify(gl)),
    len = align(json.length);
  const bytes = new Uint8Array(28 + len + cursor),
    header = new DataView(bytes.buffer);
  bytes.set(new Uint8Array(raw, 0, 20));
  header.setUint32(8, bytes.length, true);
  header.setUint32(12, len, true);
  bytes.fill(32, 20, 20 + len);
  bytes.set(json, 20);
  header.setUint32(20 + len, cursor, true);
  header.setUint32(24 + len, 0x004e4942, true);
  let offset = 28 + len;
  for (const part of chunks) {
    bytes.set(part, offset);
    offset += align(part.length);
  }
  return bytes.buffer;
}
