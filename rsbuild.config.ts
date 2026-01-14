import { defineConfig } from "@rsbuild/core";
import { pluginReact } from "@rsbuild/plugin-react";
import path from "path";

export default defineConfig({
  plugins: [pluginReact()],
  source: {
    entry: {
      index: "./src/main.tsx",
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
      "@/components": path.resolve(__dirname, "./src/components"),
      "@/contexts": path.resolve(__dirname, "./src/contexts"),
      "@/utils": path.resolve(__dirname, "./src/utils"),
      "@/pages": path.resolve(__dirname, "./src/pages"),
      "@/service": path.resolve(__dirname, "./src/service"),
      "@/types": path.resolve(__dirname, "./src/types"),
    },
  },
  server: {
    port: 5173,
  },
  html: {
    title: "RWKV Parallel Tone Converter",
  },
  output: {
    distPath: {
      root: "dist",
    },
  },
});
