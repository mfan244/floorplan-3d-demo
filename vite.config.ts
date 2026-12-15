import { defineConfig } from "vite";
export default defineConfig(({ command, isPreview }) => ({
  base: command === "build" || isPreview ? "/floorplan-3d-demo/" : "/",
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          three: ["three"],
          react: ["react", "react-dom/client"],
        },
      },
    },
  },
}));
