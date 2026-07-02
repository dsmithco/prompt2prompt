import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  // Custom domain (prompt2prompt.com) serves from the root. If you fork this
  // and serve from https://<user>.github.io/prompt2prompt/, set base to
  // "/prompt2prompt/" or export VITE_BASE before building.
  base: process.env.VITE_BASE ?? "/",
  server: {
    proxy: {
      // During `vite dev`, forward local-backend calls to a running
      // `prompt2prompt serve` instance so local mode can be developed too.
      "/api": "http://127.0.0.1:8787",
    },
  },
  build: {
    chunkSizeWarningLimit: 1500,
  },
});
