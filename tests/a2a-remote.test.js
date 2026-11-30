import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { once } from "node:events";
import http from "node:http";
import test from "node:test";

import { clearJwksCache } from "../apps/remote-agent/src/fit-auth.js";
import { createNodeRemoteServer } from "../apps/remote-agent/src/node-server.js";

function base64url(value) {
  return Buffer.from(typeof value === "string" ? value : JSON.stringify(value)).toString("base64url");
}

function signFit(privateKey, claims, algorithm = "ES256", kid = "test-kid") {
  const header = base64url({ alg: algorithm, kid, typ: "JWT" });
  const body = base64url(claims);
  const input = Buffer.from(`${header}.${body}`);
  const signature = (
    algorithm === "ES256"
      ? sign("sha256", input, { key: privateKey, dsaEncoding: "ieee-p1363" })
      : sign("RSA-SHA256", input, privateKey)
  ).toString("base64url");
  return `${header}.${body}.${signature}`;
}

async function listenServer(server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const addr = server.address();
  return `http://127.0.0.1:${addr.port}`;
}

async function closeServer(server) {
  server.closeAllConnections?.();
  await new Promise((resolve) => server.close(resolve));
}

function createMockRegulatoryFetch() {
  return async (url) => {
    const u = String(url);
    if (u.includes("vpic.nhtsa.dot.gov")) {
      return new Response(
        JSON.stringify({
          Results: [
            {
              Make: "FORD",
              Model: "F-150",
              ModelYear: "2024",
              VehicleType: "TRUCK",
              BodyClass: "Pickup",
              PlantCountry: "UNITED STATES (USA)",
              ErrorCode: "0"
            }
          ]
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    }
    if (u.includes("api.nhtsa.gov/recalls")) {
      return new Response(
        JSON.stringify({
          Count: 1,
          results: [
            {
              Manufacturer: "Ford Motor Company",
              NHTSACampaignNumber: "24V329000",
              parkIt: true,
              parkOutSide: false,
              overTheAirUpdate: false,
              ReportReceivedDate: "10/05/2024",
              Component: "STEERING:COLUMN",
              Summary: "Steering column lower shaft fastener may separate.",
              Consequence: "Loss of steering control increases crash risk.",
              Remedy: "Dealers will replace the steering column shaft fastener.",
              ModelYear: "2024",
              Make: "FORD",
              Model: "F-150"
            }
          ]
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    }
    if (u.includes("saferproducts.gov")) {
      return new Response(JSON.stringify([]), {
        status: 200,
        headers: { "content-type": "application/json" }
      });
    }
    return new Response("Not Found", { status: 404 });
  };
}

async function setupFixture(t, { appId = "11111111-2222-3333-4444-555555555555" } = {}) {
  clearJwksCache();
  const ecKeys = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const rsaKeys = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const appAri = `ari:cloud:ecosystem::app/${appId}`;

  const jwksServer = http.createServer((_req, res) => {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(
      JSON.stringify({
        keys: [
          { ...ecKeys.publicKey.export({ format: "jwk" }), kid: "ec-kid", use: "sig", alg: "ES256" },
          { ...rsaKeys.publicKey.export({ format: "jwk" }), kid: "rsa-kid", use: "sig", alg: "RS256" }
        ]
      })
    );
  });
  const jwksBase = await listenServer(jwksServer);
  t.after(() => closeServer(jwksServer));

  const { server } = createNodeRemoteServer({
    appId,
    appAri,
    jwksUrl: `${jwksBase}/jwks.json`,
    fetchImpl: createMockRegulatoryFetch(),
    logger: { info() {}, warn() {}, error() {} }
  });
  const baseUrl = await listenServer(server);
  t.after(() => closeServer(server));

  const makeToken = (alg = "ES256", overrideClaims = {}) => {
    const kid = alg === "ES256" ? "ec-kid" : "rsa-kid";
    const key = alg === "ES256" ? ecKeys.privateKey : rsaKeys.privateKey;
    return signFit(
      key,
      {
        iss: "forge/invocation-token",
        aud: appAri,
        exp: Math.floor(Date.now() / 1000) + 120,
        sub: "user-123",
        app: { installationId: "inst-1" },
        ...overrideClaims
      },
      alg,
      kid
    );
  };

  return { baseUrl, makeToken };
}

test("GET /healthz reports A2A readiness without auth", async (t) => {
  const { baseUrl } = await setupFixture(t);
  const res = await fetch(`${baseUrl}/healthz`);
  assert.equal(res.status, 200);
  const json = await res.json();
  assert.equal(json.ok, true);
  assert.equal(json.protocol, "a2a-1.0");
  assert.equal(json.configured, true);
});

test("rejects missing, tampered, expired, and wrong-audience FIT tokens", async (t) => {
  const { baseUrl, makeToken } = await setupFixture(t);
  const validBody = JSON.stringify({
    jsonrpc: "2.0",
    id: 1,
    method: "SendMessage",
    params: { message: { parts: [{ text: "hello" }] } }
  });

  // 缺失 token -> 401
  const noAuth = await fetch(`${baseUrl}/a2a/json-rpc`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: validBody
  });
  assert.equal(noAuth.status, 401);

  // 非 JSON Content-Type -> 415
  const badType = await fetch(`${baseUrl}/a2a/json-rpc`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${makeToken("ES256")}`,
      "content-type": "text/plain"
    },
    body: validBody
  });
  assert.equal(badType.status, 415);

  // 篡改签名 -> 401
  const tamperedParts = makeToken("RS256").split(".");
  tamperedParts[2] = "AAAA" + tamperedParts[2].slice(4);
  const badSig = await fetch(`${baseUrl}/a2a/json-rpc`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${tamperedParts.join(".")}`,
      "content-type": "application/json"
    },
    body: validBody
  });
  assert.equal(badSig.status, 401);

  // 错误 audience -> 403
  const wrongAud = await fetch(`${baseUrl}/a2a/json-rpc`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${makeToken("ES256", { aud: "ari:cloud:ecosystem::app/other" })}`,
      "content-type": "application/json"
    },
    body: validBody
  });
  assert.equal(wrongAud.status, 403);

  // 过期 token -> 401
  const expired = await fetch(`${baseUrl}/a2a/json-rpc`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${makeToken("ES256", { exp: Math.floor(Date.now() / 1000) - 120 })}`,
      "content-type": "application/json"
    },
    body: validBody
  });
  assert.equal(expired.status, 401);
});

test("SendMessage accepts both ES256 & RS256 FITs, retains initial working state, and returns Playbook", async (t) => {
  const { baseUrl, makeToken } = await setupFixture(t);

  for (const alg of ["ES256", "RS256"]) {
    const res = await fetch(`${baseUrl}/a2a/json-rpc`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${makeToken(alg)}`,
        "content-type": "application/json"
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: `req-${alg}`,
        method: "SendMessage",
        params: {
          message: {
            contextId: `ctx-${alg}`,
            parts: [
              {
                data: {
                  invocationContext: {
                    workItem: { id: "FLT-42" },
                    tenantId: "tenant-1",
                    invokerId: "user-1"
                  }
                }
              },
              { text: "Please inspect VIN 1FTFW1E84RFA00001 for recalls" }
            ]
          }
        }
      })
    });

    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.result.task.status.state, "TASK_STATE_COMPLETED");
    assert.equal(body.result.task.status.message.role, "ROLE_AGENT");
    assert.ok(body.result.task.history.length >= 3);
    assert.ok(body.result.task.artifacts.length === 1);
    assert.match(body.result.task.artifacts[0].parts[0].text, /24V329000/);
    assert.match(body.result.task.artifacts[0].parts[0].text, /DO NOT DRIVE/);
  }
});

test("SendStreamingMessage emits ordered SSE with collapsed <details> (never <details open>), GetTask and CancelTask work", async (t) => {
  const { baseUrl, makeToken } = await setupFixture(t);
  const res = await fetch(`${baseUrl}/a2a/json-rpc`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${makeToken("ES256")}`,
      "content-type": "application/json"
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: "stream-1",
      method: "SendStreamingMessage",
      params: {
        message: {
          contextId: "ctx-stream-1",
          parts: [{ text: "Check VIN 1FTFW1E84RFA00001" }]
        }
      }
    })
  });

  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type") || "", /text\/event-stream/);
  const streamText = await res.text();

  // 严格禁用 <details open>（Atlassian 官方文档不兼容）与已废弃的 final 字段
  assert.doesNotMatch(streamText, /<details\s+open/i);
  assert.match(streamText, /<details>/);
  assert.match(streamText, /TASK_STATE_WORKING/);
  assert.match(streamText, /artifactUpdate/);
  assert.match(streamText, /TASK_STATE_COMPLETED/);
  assert.doesNotMatch(streamText, /"final":/);
  assert.match(streamText, /"statusUpdate":\{/);
  assert.match(streamText, /"metadata":\{\}/);

  // 解析首个 task.id 并验证 GetTask & CancelTask
  const firstLine = streamText.split("\n\n").find((l) => l.startsWith("data:"));
  const firstEvent = JSON.parse(firstLine.replace(/^data:\s*/, ""));
  const taskId = firstEvent.result.task.id;

  const getRes = await fetch(`${baseUrl}/a2a/json-rpc`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${makeToken("ES256")}`,
      "content-type": "application/json"
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: "get-1",
      method: "GetTask",
      params: { id: taskId }
    })
  });
  const getJson = await getRes.json();
  assert.equal(getJson.result.task.status.state, "TASK_STATE_COMPLETED");

  const cancelRes = await fetch(`${baseUrl}/a2a/json-rpc`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${makeToken("ES256")}`,
      "content-type": "application/json"
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: "cancel-1",
      method: "CancelTask",
      params: { id: taskId }
    })
  });
  const cancelJson = await cancelRes.json();
  assert.equal(cancelJson.result.task.status.state, "TASK_STATE_CANCELED");
});

test("JSON-RPC malformed JSON, unknown method, and lifecycle routes behave deterministically", async (t) => {
  const { baseUrl, makeToken } = await setupFixture(t);

  const parseErr = await fetch(`${baseUrl}/a2a/json-rpc`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${makeToken("ES256")}`,
      "content-type": "application/json"
    },
    body: "{bad-json"
  });
  assert.equal(parseErr.status, 400);
  assert.equal((await parseErr.json()).error.code, -32700);

  const methodErr = await fetch(`${baseUrl}/a2a/json-rpc`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${makeToken("ES256")}`,
      "content-type": "application/json"
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 9, method: "UnknownMethod", params: {} })
  });
  assert.equal(methodErr.status, 200);
  assert.equal((await methodErr.json()).error.code, -32601);

  const installed = await fetch(`${baseUrl}/lifecycle/installed`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${makeToken("ES256")}`,
      "content-type": "application/json"
    },
    body: JSON.stringify({ installationId: "inst-1" })
  });
  assert.equal(installed.status, 200);
  assert.equal((await installed.json()).ok, true);
});
