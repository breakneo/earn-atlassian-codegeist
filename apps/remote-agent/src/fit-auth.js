// Forge Invocation Token (FIT) 零依赖密码学验签器
// 原生兼容 Web Crypto API (Node.js 24 & Cloudflare Workers)，支持 ES256 与 RS256

export const DEFAULT_JWKS_URL =
  "https://forge.cdn.prod.atlassian-dev.net/.well-known/jwks.json";
export const DEFAULT_EXPECTED_ISSUER = "forge/invocation-token";

const DEFAULT_JWKS_TTL_MS = 5 * 60 * 1000;
const jwksCache = new Map();

function decodeBase64UrlToBytes(segment) {
  const normalized = segment.replace(/-/g, "+").replace(/_/g, "/");
  const padLen = (4 - (normalized.length % 4)) % 4;
  const padded = normalized + "=".repeat(padLen);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function decodeBase64UrlJson(segment) {
  const bytes = decodeBase64UrlToBytes(segment);
  const text = new TextDecoder().decode(bytes);
  return JSON.parse(text);
}

async function fetchJwksKeys(jwksUrl, jwksFetcher, forceRefresh = false) {
  const now = Date.now();
  const cached = jwksCache.get(jwksUrl);
  if (!forceRefresh && cached && cached.expiresAt > now) {
    return cached.keys;
  }
  const response = await jwksFetcher(jwksUrl, {
    method: "GET",
    headers: { Accept: "application/json" }
  });
  if (!response.ok) {
    throw new Error(`Failed to fetch JWKS (${response.status})`);
  }
  const data = await response.json();
  const keys = Array.isArray(data?.keys) ? data.keys : [];
  jwksCache.set(jwksUrl, {
    keys,
    expiresAt: now + DEFAULT_JWKS_TTL_MS
  });
  return keys;
}

function matchJwk(keys, kid, alg) {
  return keys.find((key) => {
    if (key.kid !== kid) return false;
    if (alg === "ES256") return key.kty === "EC" && key.crv === "P-256";
    if (alg === "RS256") return key.kty === "RSA";
    return false;
  });
}

async function verifySignatureWithJwk(alg, jwk, signingInputBytes, signatureBytes) {
  if (alg === "ES256") {
    const cryptoKey = await globalThis.crypto.subtle.importKey(
      "jwk",
      jwk,
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["verify"]
    );
    return globalThis.crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      cryptoKey,
      signatureBytes,
      signingInputBytes
    );
  }

  if (alg === "RS256") {
    const cryptoKey = await globalThis.crypto.subtle.importKey(
      "jwk",
      jwk,
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["verify"]
    );
    return globalThis.crypto.subtle.verify(
      "RSASSA-PKCS1-v1_5",
      cryptoKey,
      signatureBytes,
      signingInputBytes
    );
  }

  return false;
}

export function clearJwksCache() {
  jwksCache.clear();
}

/**
 * 验证 Atlassian Forge Invocation Token (FIT)
 * 绝不在错误信息或日志中输出任何原始 token 字符
 */
export async function verifyForgeInvocationToken(
  authHeader,
  {
    expectedAudience,
    expectedIssuer = DEFAULT_EXPECTED_ISSUER,
    jwksUrl = DEFAULT_JWKS_URL,
    jwksFetcher = fetch,
    clockToleranceSeconds = 30
  } = {}
) {
  if (!expectedAudience) {
    const err = new Error("Server misconfiguration: expectedAudience is required");
    err.statusCode = 500;
    throw err;
  }

  if (typeof authHeader !== "string" || !authHeader.startsWith("Bearer ")) {
    const err = new Error("Missing or malformed Bearer Authorization header");
    err.statusCode = 401;
    throw err;
  }

  const token = authHeader.slice("Bearer ".length).trim();
  const parts = token.split(".");
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) {
    const err = new Error("FIT must be a three-part JWT");
    err.statusCode = 401;
    throw err;
  }

  const [encodedHeader, encodedPayload, encodedSignature] = parts;
  let header;
  let claims;
  try {
    header = decodeBase64UrlJson(encodedHeader);
    claims = decodeBase64UrlJson(encodedPayload);
  } catch {
    const err = new Error("Invalid FIT JWT encoding");
    err.statusCode = 401;
    throw err;
  }

  if (!["ES256", "RS256"].includes(header?.alg)) {
    const err = new Error(`Unsupported FIT signing algorithm: ${header?.alg || "missing"}`);
    err.statusCode = 401;
    throw err;
  }
  if (typeof header?.kid !== "string" || !header.kid) {
    const err = new Error("FIT header missing signing key ID (kid)");
    err.statusCode = 401;
    throw err;
  }

  let keys = await fetchJwksKeys(jwksUrl, jwksFetcher, false);
  let jwk = matchJwk(keys, header.kid, header.alg);
  if (!jwk) {
    keys = await fetchJwksKeys(jwksUrl, jwksFetcher, true);
    jwk = matchJwk(keys, header.kid, header.alg);
  }
  if (!jwk) {
    const err = new Error("Unknown FIT signing key");
    err.statusCode = 401;
    throw err;
  }

  const signingInputBytes = new TextEncoder().encode(`${encodedHeader}.${encodedPayload}`);
  const signatureBytes = decodeBase64UrlToBytes(encodedSignature);
  const signatureValid = await verifySignatureWithJwk(
    header.alg,
    jwk,
    signingInputBytes,
    signatureBytes
  );
  if (!signatureValid) {
    const err = new Error("Invalid FIT cryptographic signature");
    err.statusCode = 401;
    throw err;
  }

  const audMatches =
    claims?.aud === expectedAudience ||
    (Array.isArray(claims?.aud) && claims.aud.includes(expectedAudience));

  if (claims?.iss !== expectedIssuer || !audMatches) {
    const err = new Error("Forbidden FIT issuer or audience mismatch");
    err.statusCode = 403;
    throw err;
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(claims?.exp) || claims.exp + clockToleranceSeconds <= nowSec) {
    const err = new Error("Expired FIT token");
    err.statusCode = 401;
    throw err;
  }
  if (claims?.nbf !== undefined && claims.nbf - clockToleranceSeconds > nowSec) {
    const err = new Error("FIT token not yet active");
    err.statusCode = 401;
    throw err;
  }

  return claims;
}
