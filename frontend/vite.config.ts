import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// The production build is written into the Python backend package so FastAPI can serve it.
export default defineConfig({
  plugins: [react()],
  build: { outDir: "../backend/marketmind/web", emptyOutDir: true },
  server: { port: 5173, proxy: { "/api": "http://127.0.0.1:8000" } },
  test: { environment: "node" },
});
