// RecallDispatch 标准 Web Fetch 路由器与 Cloudflare Worker 入口
// 原生兼容 Cloudflare Workers 以及 Node 24 HTTP adapter

import { createA2aHandler } from "./a2a-handler.js";
import { DEFAULT_JWKS_URL, verifyForgeInvocationToken } from "./fit-auth.js";

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" }
  });
}

export function createRemoteRouter({
  appId,
  appAri,
  jwksUrl = DEFAULT_JWKS_URL,
  jwksFetcher = fetch,
  fetchImpl = fetch,
  enableJiraWriteback = false,
  logger = console
} = {}) {
  const resolvedAppAri = appAri || (appId ? `ari:cloud:ecosystem::app/${appId}` : "");
  const a2a = createA2aHandler({ fetchImpl, enableJiraWriteback, logger });
  const installations = new Map();

  async function handleRequest(request, runtimeEnv = {}) {
    const url = new URL(request.url);
    const effectiveAppId = runtimeEnv.FORGE_APP_ID || appId;
    const effectiveAppAri =
      runtimeEnv.FORGE_APP_ARI ||
      resolvedAppAri ||
      (effectiveAppId ? `ari:cloud:ecosystem::app/${effectiveAppId}` : "");
    const effectiveJwksUrl = runtimeEnv.FORGE_JWKS_URL || jwksUrl;

    if (request.method === "GET" && url.pathname === "/healthz") {
      return jsonResponse({
        ok: true,
        service: "recalldispatch-a2a",
        protocol: "a2a-1.0",
        streaming: true,
        configured: Boolean(effectiveAppAri && !effectiveAppAri.includes("REPLACE_WITH"))
      });
    }

    if (
      request.method === "POST" &&
      (url.pathname === "/a2a/json-rpc" ||
        url.pathname === "/lifecycle/installed" ||
        url.pathname === "/lifecycle/uninstalled")
    ) {
      if (!effectiveAppAri || effectiveAppAri.includes("REPLACE_WITH")) {
        return jsonResponse({ error: "FORGE_APP_ID is not configured" }, 500);
      }

      let fitClaims;
      try {
        fitClaims = await verifyForgeInvocationToken(request.headers.get("authorization"), {
          expectedAudience: effectiveAppAri,
          jwksUrl: effectiveJwksUrl,
          jwksFetcher
        });
      } catch (err) {
        logger.warn?.(`FIT validation failed on ${url.pathname}: ${err.message}`);
        return new Response(JSON.stringify({ error: err.message }), {
          status: err.statusCode || 401,
          headers: { "content-type": "application/json" }
        });
      }

      if (url.pathname === "/lifecycle/installed") {
        let payload = {};
        try {
          payload = await request.json();
        } catch {
          payload = {};
        }
        const installationId = fitClaims?.app?.installationId || payload?.installationId || "default";
        installations.set(installationId, {
          installedAt: new Date().toISOString(),
          apiBaseUrl: fitClaims?.app?.apiBaseUrl || null
        });
        return jsonResponse({ ok: true, installationId });
      }

      if (url.pathname === "/lifecycle/uninstalled") {
        const installationId = fitClaims?.app?.installationId || "default";
        installations.delete(installationId);
        return jsonResponse({ ok: true, removed: installationId });
      }

      // /a2a/json-rpc 强制校验 JSON Content-Type
      const contentType = request.headers.get("content-type") || "";
      if (!contentType.toLowerCase().startsWith("application/json")) {
        logger.info?.(
          JSON.stringify({
            event: "a2a.http",
            path: url.pathname,
            contentType,
            a2aVersion: request.headers.get("a2a-version") || "",
            status: 415
          })
        );
        return new Response(null, { status: 415 });
      }

      const rawBody = await request.text();
      const userToken = request.headers.get("x-forge-oauth-user") || undefined;
      const res = await a2a.handleRpc(rawBody, { fitClaims, userToken });
      logger.info?.(
        JSON.stringify({
          event: "a2a.http",
          path: url.pathname,
          contentType,
          a2aVersion: request.headers.get("a2a-version") || "",
          status: res.status
        })
      );
      return res;
    }

    return new Response("Not Found", { status: 404 });
  }

  return {
    fetch: handleRequest,
    installations,
    a2a
  };
}

const defaultRouter = createRemoteRouter();

export default {
  fetch(request, env) {
    return defaultRouter.fetch(request, env);
  }
};
