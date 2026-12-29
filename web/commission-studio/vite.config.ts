import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

const upstreams: Record<string, string> = {
  valuations: process.env.ATELIER_URL ?? "http://127.0.0.1:8088",
  commissions: process.env.ATELIER_URL ?? "http://127.0.0.1:8088",
  "gemology/valuate": process.env.GEMOLOGY_URL ?? "http://127.0.0.1:8094",
  "sizing/convert": process.env.RING_ATELIER_URL ?? "http://127.0.0.1:8096",
  "engraving/validate": process.env.RING_ATELIER_URL ?? "http://127.0.0.1:8096",
  "production/estimate": process.env.RING_ATELIER_URL ?? "http://127.0.0.1:8096",
  "production/commissions": process.env.RING_ATELIER_URL ?? "http://127.0.0.1:8096",
  "aftercare/estimates": process.env.AFTERCARE_URL ?? "http://127.0.0.1:8098",
  "aftercare/tickets": process.env.AFTERCARE_URL ?? "http://127.0.0.1:8098",
};

const proxy = Object.fromEntries([
  ...Object.entries(upstreams).map(([path, target]) => {
    const tracking = path === "production/commissions" || path === "aftercare/tickets";
    const escaped = path.replaceAll("/", "\\/");
    return [
      "^/studio-api/api/v1/" + escaped + (tracking ? "(?:/[A-Z0-9-]+)?" : "") + "$",
      { target, changeOrigin: true, rewrite: (url: string) => url.replace(/^\/studio-api/, "") },
    ] as const;
  }),
  ...[
    ["valuation", "ATELIER_URL", 8088, "healthz"],
    ["gemology", "GEMOLOGY_URL", 8094, "healthz"],
    ["ring", "RING_ATELIER_URL", 8096, "healthz"],
    ["aftercare", "AFTERCARE_URL", 8098, "health"],
  ].map(([name, env, port, health]) => [
    "^/studio-api/health/" + name + "$",
    {
      target: process.env[String(env)] ?? "http://127.0.0.1:" + port,
      changeOrigin: true,
      rewrite: () => "/" + health,
    },
  ] as const),
]);

export default defineConfig({
  plugins: [react()],
  base: "./",
  build: {
    outDir: "../../commission-studio",
    emptyOutDir: true,
    assetsDir: "bundle",
  },
  server: { port: 5173, open: false, proxy },
  test: {
    environment: "jsdom",
    setupFiles: ["./tests/setup.ts"],
    include: ["tests/**/*.test.{ts,tsx}"],
    restoreMocks: true,
  },
});
