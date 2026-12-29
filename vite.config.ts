import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "node:path";

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
      "@shared": path.resolve(__dirname, "./shared"),
    },
  },
  // MapLibre's worker is an ES module with its own imports.
  worker: { format: "es" },
  build: {
    // MapLibre is about 1 MB on its own. It loads only inside a trip, after the page is usable.
    chunkSizeWarningLimit: 1100,
    rollupOptions: {
      output: {
        manualChunks: {
          firebase: ["firebase/app", "firebase/auth", "firebase/firestore", "firebase/functions"],
          react: ["react", "react-dom", "react-router-dom"],
        },
      },
    },
  },
  test: { include: ["src/**/*.test.ts", "functions/test/**/*.test.ts"] },
  server: {
    port: 5173,
  },
});
