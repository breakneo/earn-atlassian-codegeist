// Node.js 24 原生 HTTP 服务端适配器，直接复用 Worker Fetch 路由器
import http from "node:http";
import { createRemoteRouter } from "./worker.js";

function readRequestBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

export function createNodeRemoteServer(options = {}) {
  const router = createRemoteRouter({
    appId: options.appId ?? process.env.FORGE_APP_ID ?? "dev-local-app",
    appAri: options.appAri ?? process.env.FORGE_APP_ARI,
    jwksUrl: options.jwksUrl ?? process.env.FORGE_JWKS_URL,
    jwksFetcher: options.jwksFetcher,
    fetchImpl: options.fetchImpl,
    enableJiraWriteback: options.enableJiraWriteback ?? false,
    logger: options.logger ?? console
  });

  const server = http.createServer(async (req, res) => {
    try {
      const origin = `http://${req.headers.host || "127.0.0.1"}`;
      const fullUrl = new URL(req.url || "/", origin);
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) {
        if (Array.isArray(v)) {
          for (const item of v) headers.append(k, item);
        } else if (v !== undefined) {
          headers.set(k, v);
        }
      }

      const hasBody = req.method !== "GET" && req.method !== "HEAD";
      const bodyBuffer = hasBody ? await readRequestBody(req) : undefined;
      const webRequest = new Request(fullUrl, {
        method: req.method,
        headers,
        body: hasBody ? bodyBuffer : undefined
      });

      const webResponse = await router.fetch(webRequest);
      const resHeaders = {};
      webResponse.headers.forEach((value, key) => {
        resHeaders[key] = value;
      });
      res.writeHead(webResponse.status, resHeaders);

      if (!webResponse.body) {
        res.end();
        return;
      }

      const reader = webResponse.body.getReader();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        res.write(Buffer.from(value));
      }
      res.end();
    } catch (err) {
      if (!res.headersSent) {
        res.writeHead(500, { "content-type": "application/json" });
      }
      res.end(
        JSON.stringify({
          error: err instanceof Error ? err.message : "Internal Server Error"
        })
      );
    }
  });

  return { server, router };
}

// 仅当直接运行本文件时监听端口
const isMain =
  typeof process !== "undefined" &&
  process.argv[1] &&
  import.meta.url.endsWith(process.argv[1].replace(/\\/g, "/"));

if (isMain) {
  const port = Number(process.env.PORT || 8787);
  const { server } = createNodeRemoteServer();
  server.listen(port, "127.0.0.1", () => {
    console.log(`[RecallDispatch A2A] listening on http://127.0.0.1:${port}`);
  });
}
