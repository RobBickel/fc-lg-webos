import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  base: "./",                 // webOS loads the app from the file system
  build: { target: "es2017" }, // webOS 5+ (Chromium 68+)
  test: { environment: "jsdom", globals: true, setupFiles: ["test/setup.ts"], include: ["test/**/*.test.tsx"] },
});
