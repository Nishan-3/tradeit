import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig(({ command, mode }) => {
  const origin = loadEnv(mode, process.cwd()).VITE_API_ORIGIN;
  if (command === "build" && process.env.VERCEL && !origin) {
    throw new Error("Vercel builds require VITE_API_ORIGIN.");
  }
  if (origin) {
    let parsed: URL;
    try { parsed = new URL(origin); } catch { throw new Error("Invalid VITE_API_ORIGIN."); }
    if (parsed.protocol !== "https:" || parsed.origin !== origin) {
      throw new Error("VITE_API_ORIGIN must be an HTTPS origin without a path or trailing slash.");
    }
  }
  return {
    plugins: [react(), tailwindcss()],
    server: {
      proxy: {
        "/api": { target: "http://localhost:4000", changeOrigin: true }
      }
    }
  };
});
