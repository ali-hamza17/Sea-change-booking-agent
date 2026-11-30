import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

// In local development, serve POST /api/chat with the same handler Vercel uses in production.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  return {
    plugins: [
      react(),
      {
        name: "local-api",
        configureServer(server) {
          server.middlewares.use("/api/chat", async (req, res) => {
            if (req.method !== "POST") {
              res.statusCode = 405;
              return res.end();
            }
            let raw = "";
            for await (const chunk of req) raw += chunk;
            let body: unknown;
            try {
              body = JSON.parse(raw || "{}");
            } catch {
              body = {};
            }
            const { handleChat } = await server.ssrLoadModule("/src/agent/handleChat.ts");
            const result = await handleChat(body, env);
            res.statusCode = result.status;
            res.setHeader("Content-Type", "application/json");
            res.end(JSON.stringify(result.body));
          });
        },
      },
    ],
    test: { environment: "node" },
  };
});
