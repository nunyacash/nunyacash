import { defineConfig, loadEnv, type Plugin } from "vite";
import preact from "@preact/preset-vite";
import { handle } from "./server/proxy";

// Serves /api/* in dev with the same code the Vercel edge function runs.
function apiProxy(env: Record<string, string>): Plugin {
  return {
    name: "nunya-api-proxy",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!req.url?.startsWith("/api/")) return next();
        const chunks: Buffer[] = [];
        for await (const c of req) chunks.push(c as Buffer);
        const headers = new Headers();
        for (const [k, v] of Object.entries(req.headers)) if (typeof v === "string") headers.set(k, v);
        const body = req.method === "GET" || req.method === "HEAD" ? undefined : Buffer.concat(chunks);
        const request = new Request(`http://${req.headers.host}${req.url}`, { method: req.method, headers, body });
        const response = await handle(request, env);
        res.statusCode = response.status;
        response.headers.forEach((v, k) => res.setHeader(k, v));
        res.end(Buffer.from(await response.arrayBuffer()));
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  return {
    plugins: [preact(), apiProxy(env)],
    define: { "process.env.NODE_DEBUG": "false", global: "globalThis" },
    resolve: { alias: { buffer: "buffer/" } },
    build: { target: "es2022", chunkSizeWarningLimit: 4000 },
    optimizeDeps: { esbuildOptions: { target: "es2022" } },
  };
});
