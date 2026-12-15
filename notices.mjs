import fs from "node:fs";
const dest = "dist/sources/";
fs.mkdirSync(dest, { recursive: true });
fs.copyFileSync("LICENSE", "dist/LICENSE");
const files = [
  "sculta.zip",
  "README.md",
  "LICENSE",
  "index.html",
  "main.tsx",
  "app.tsx",
  "style.css",
  "viewer.ts",
  "model.ts",
  "recognize.ts",
  "trace.ts",
  "dimensions.ts",
  "features.ts",
  "finishes.ts",
  "example.json",
  "tsconfig.json",
  "vite.config.ts",
  "package.json",
  "package-lock.json",
  "test.mjs",
  "notices.mjs",
  ".github/workflows/deploy.yml",
];
const sourceName = name => name === "index.html" ? "index.html.txt" : name.split("/").pop();
for (const name of files) fs.copyFileSync(name, dest + sourceName(name));
const licenses = [
  "react",
  "react-dom",
  "scheduler",
  "three",
  "lucide-react",
  "@techstark/opencv-js",
  "sculta-3d",
].map(
  (pkg) =>
    pkg + "\n" + fs.readFileSync("node_modules/" + pkg + "/LICENSE", "utf8"),
);
fs.writeFileSync(dest + "licenses.txt", licenses.join("\n\n"));
fs.writeFileSync(
  dest + "index.html",
  "<!doctype html><meta charset=utf-8><title>Planform source</title><h1>Planform · GPL-3.0-or-later</h1><p>Sculta 0.4.7 © wrong-nebula · unmodified WASM · corresponding source in sculta.zip</p><p>Build with Node 24, npm ci and npm run build. Restore deploy.yml in .github/workflows/.</p>" +
    ["licenses.txt", ...files]
      .map(
        (f) =>
          '<p><a download="'+f.split("/").pop()+'" href="' + sourceName(f) + '">' + f + "</a></p>",
      )
      .join(""),
);
