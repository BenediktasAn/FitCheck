import { readFileSync } from "node:fs";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const host = process.env.FITCHECK_HOST ?? "localhost";
const keyFile = process.env.FITCHECK_HTTPS_KEY;
const certFile = process.env.FITCHECK_HTTPS_CERT;
const https = keyFile && certFile ? { key: readFileSync(keyFile), cert: readFileSync(certFile) } : undefined;

export default defineConfig({
  plugins: [react()],
  server: {
    host,
    port: 5173,
    strictPort: true,
    https,
    proxy: {
      "/api": "http://127.0.0.1:4000",
      "/ws": { target: "ws://127.0.0.1:4000", ws: true }
    }
  },
  test: {
    environment: "node"
  }
});
