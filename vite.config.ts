import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    outDir: "dist",
    sourcemap: false,
  },
  server: {
    proxy: {
      // For `npm run dev` against a separately running `wrangler pages dev`.
      "/api": "http://localhost:8788",
    },
  },
});
