import path from "path"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"
import { inspectAttr } from 'kimi-plugin-inspect-react'

// https://vite.dev/config/
export default defineConfig({
  base: './',
  plugins: [inspectAttr(), react()],
  server: {
    port: 3000,
  },
  optimizeDeps: {
    // DuckDB-WASM ships pre-built ESM + wasm/worker assets; Vite's dep
    // pre-bundling breaks its Emscripten glue.
    exclude: ['@duckdb/duckdb-wasm'],
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
