// 免 API Key 官方政府召回与 VIN 解码数据接入层（NHTSA vPIC / NHTSA Recalls / CPSC SaferProducts）
// 兼容 Node.js 22+ 与 Cloudflare Workers 原生 fetch 运行时

import { FALLBACK_RECALLS } from "./demo-data.js";

const REQUEST_TIMEOUT_MS = 10_000;
const USER_AGENT = "RecallDispatch-Codegeist2026/0.1";

/**
 * 校验标准 17 位 VIN（排除 I、O、Q 字母）
 */
export function isValidVin(vin) {
  if (typeof vin !== "string") return false;
  const cleaned = vin.trim().toUpperCase();
  return /^[A-HJ-NPR-Z0-9]{17}$/.test(cleaned);
}

/**
 * 规范化字符串，便于跨数据源匹配比对
 */
export function normalizeToken(value) {
  return String(value ?? "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, " ")
    .trim();
}

function buildFetchInit() {
  const init = {
    method: "GET",
    headers: {
      Accept: "application/json",
      "User-Agent": USER_AGENT
    }
  };
  if (typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function") {
    init.signal = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  }
  return init;
}

/**
 * 将 NHTSA 原始召回条目归一化为标准 RecallRecord
 */
export function normalizeNhtsaRecall(raw, queryMeta = {}) {
  const campaignNumber = String(raw?.NHTSACampaignNumber ?? raw?.campaignNumber ?? "").trim();
  const make = normalizeToken(raw?.Make ?? queryMeta.make ?? "");
  const model = String(raw?.Model ?? queryMeta.model ?? "").trim();
  const modelYear = Number(raw?.ModelYear ?? queryMeta.modelYear ?? 0) || null;

  return {
    id: `NHTSA-${campaignNumber || `${make}-${modelYear || "NA"}`}`,
    source: "NHTSA",
    campaignNumber: campaignNumber || "UNKNOWN",
    manufacturer: String(raw?.Manufacturer ?? make ?? "Unknown Manufacturer").trim(),
    make,
    model,
    modelYear,
    component: String(raw?.Component ?? "GENERAL").trim(),
    summary: String(raw?.Summary ?? "").trim(),
    consequence: String(raw?.Consequence ?? "").trim(),
    remedy: String(raw?.Remedy ?? "").trim(),
    notes: String(raw?.Notes ?? "").trim(),
    parkIt: Boolean(raw?.parkIt),
    parkOutSide: Boolean(raw?.parkOutSide),
    overTheAirUpdate: Boolean(raw?.overTheAirUpdate),
    reportDate: String(raw?.ReportReceivedDate ?? "").trim(),
    sourceUrl: campaignNumber
      ? `https://www.nhtsa.gov/recalls?nhtsaId=${encodeURIComponent(campaignNumber)}`
      : "https://www.nhtsa.gov/recalls",
    isFallback: false
  };
}

/**
 * 将 CPSC SaferProducts 原始召回条目归一化为标准 RecallRecord
 */
export function normalizeCpscRecall(raw) {
  const recallNumber = String(raw?.RecallNumber ?? raw?.RecallID ?? "").trim();
  const products = Array.isArray(raw?.Products) ? raw.Products : [];
  const hazards = Array.isArray(raw?.Hazards) ? raw.Hazards : [];
  const remedies = Array.isArray(raw?.Remedies) ? raw.Remedies : [];
  const manufacturers = Array.isArray(raw?.Manufacturers) ? raw.Manufacturers : [];

  const productNames = products
    .map((item) => item?.Name || item?.Type || item?.Model || "")
    .filter(Boolean);
  const hazardText = hazards.map((item) => item?.Name || "").filter(Boolean).join("; ");
  const remedyText = remedies.map((item) => item?.Name || "").filter(Boolean).join("; ");
  const manufacturerName =
    manufacturers.map((item) => item?.Name || "").filter(Boolean).join(", ") || "CPSC Reported Vendor";

  const title = String(raw?.Title ?? productNames[0] ?? "CPSC Consumer Product Recall").trim();
  const description = String(raw?.Description ?? "").trim();
  const combinedRiskText = `${title} ${description} ${hazardText}`.toLowerCase();
  const isThermalOrFire = /(fire|burn|thermal|lithium|battery|smoke|explod|overheat)/i.test(combinedRiskText);

  return {
    id: `CPSC-${recallNumber || raw?.RecallID || "UNKNOWN"}`,
    source: "CPSC",
    campaignNumber: recallNumber || String(raw?.RecallID ?? "UNKNOWN"),
    manufacturer: manufacturerName,
    make: manufacturerName,
    model: productNames.join(", ") || title,
    modelYear: null,
    component: productNames[0] || "CONSUMER / INDUSTRIAL EQUIPMENT",
    summary: description || title,
    consequence: hazardText || "Reported safety hazard requiring immediate inspection.",
    remedy: remedyText || String(raw?.ConsumerContact ?? "Contact manufacturer for recall remedy."),
    notes: String(raw?.ConsumerContact ?? "").trim(),
    parkIt: false,
    parkOutSide: isThermalOrFire,
    overTheAirUpdate: false,
    reportDate: String(raw?.RecallDate ?? "").slice(0, 10),
    sourceUrl: String(raw?.URL ?? "https://www.cpsc.gov/Recalls").trim(),
    isFallback: false
  };
}

/**
 * 调用 NHTSA vPIC 解码 17 位 VIN
 */
export async function decodeVin(vin, fetchImpl = fetch) {
  const cleanVin = String(vin ?? "").trim().toUpperCase();
  if (!isValidVin(cleanVin)) {
    return {
      ok: false,
      vin: cleanVin,
      error: "Invalid VIN format: expected 17 alphanumeric characters (excluding I, O, Q)."
    };
  }

  const url = `https://vpic.nhtsa.dot.gov/api/vehicles/decodevinvalues/${encodeURIComponent(cleanVin)}?format=json`;
  try {
    const response = await fetchImpl(url, buildFetchInit());
    if (!response.ok) {
      return {
        ok: false,
        vin: cleanVin,
        error: `NHTSA vPIC returned HTTP ${response.status}`
      };
    }
    const payload = await response.json();
    const row = Array.isArray(payload?.Results) ? payload.Results[0] : null;
    if (!row || (!row.Make && !row.Model)) {
      return {
        ok: false,
        vin: cleanVin,
        error: "NHTSA vPIC could not decode Make/Model for this VIN."
      };
    }

    return {
      ok: true,
      vin: cleanVin,
      make: String(row.Make || "").trim().toUpperCase(),
      model: String(row.Model || "").trim(),
      modelYear: Number(row.ModelYear) || null,
      vehicleType: String(row.VehicleType || "").trim(),
      bodyClass: String(row.BodyClass || "").trim(),
      plantCountry: String(row.PlantCountry || "").trim(),
      errorCode: String(row.ErrorCode || "").trim(),
      dataSource: "live"
    };
  } catch (err) {
    return {
      ok: false,
      vin: cleanVin,
      error: err instanceof Error ? err.message : "Failed to reach NHTSA vPIC API"
    };
  }
}

/**
 * 查询 NHTSA 官方车辆召回接口，异常时回退到内置真实快照
 */
export async function fetchNhtsaRecalls({ make, model, modelYear }, fetchImpl = fetch) {
  const cleanMake = String(make ?? "").trim();
  const cleanModel = String(model ?? "").trim();
  const cleanYear = String(modelYear ?? "").trim();

  if (!cleanMake || !cleanModel || !cleanYear) {
    return {
      records: [],
      dataSource: "skipped",
      warning: "Missing make, model, or modelYear for NHTSA lookup."
    };
  }

  const url =
    `https://api.nhtsa.gov/recalls/recallsByVehicle` +
    `?make=${encodeURIComponent(cleanMake)}` +
    `&model=${encodeURIComponent(cleanModel)}` +
    `&modelYear=${encodeURIComponent(cleanYear)}`;

  try {
    const response = await fetchImpl(url, buildFetchInit());
    const text = await response.text();
    let payload = null;
    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }

    // NHTSA 在确无召回时可能返回 400 且 Count === 0 或 "No results found"
    if (!response.ok) {
      const msg = String(payload?.Message ?? payload?.message ?? "");
      if ((response.status === 400 || response.status === 404) && (payload?.Count === 0 || /no results/i.test(msg))) {
        return {
          records: [],
          dataSource: "live",
          fetchedAt: new Date().toISOString()
        };
      }
      throw new Error(`NHTSA API returned HTTP ${response.status}`);
    }

    const rawList = Array.isArray(payload?.results)
      ? payload.results
      : Array.isArray(payload?.Results)
        ? payload.Results
        : [];

    const records = rawList.map((item) =>
      normalizeNhtsaRecall(item, { make: cleanMake, model: cleanModel, modelYear: cleanYear })
    );

    return {
      records,
      dataSource: "live",
      fetchedAt: new Date().toISOString()
    };
  } catch (err) {
    const targetMake = normalizeToken(cleanMake);
    const targetModel = normalizeToken(cleanModel);
    const fallback = FALLBACK_RECALLS.filter(
      (r) =>
        r.source === "NHTSA" &&
        normalizeToken(r.make) === targetMake &&
        normalizeToken(r.model) === targetModel &&
        String(r.modelYear) === cleanYear
    );
    return {
      records: fallback,
      dataSource: "cached-fallback",
      warning: err instanceof Error ? err.message : "NHTSA request failed; using cached snapshot.",
      fetchedAt: new Date().toISOString()
    };
  }
}

/**
 * 查询 CPSC SaferProducts 官方召回接口，按关键词过滤
 */
export async function fetchCpscRecalls(
  { query = "", recallDateStart = "2026-01-01", limit = 25 } = {},
  fetchImpl = fetch
) {
  const url = `https://www.saferproducts.gov/RestWebServices/Recall?format=json&RecallDateStart=${encodeURIComponent(
    recallDateStart
  )}`;

  const tokens = String(query ?? "")
    .toLowerCase()
    .split(/[\s,;]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);

  const filterNormalized = (list) => {
    if (tokens.length === 0) return list.slice(0, limit);
    return list
      .filter((item) => {
        const haystack = `${item.title || ""} ${item.model} ${item.component} ${item.summary} ${item.consequence} ${item.manufacturer}`.toLowerCase();
        return tokens.some((tok) => haystack.includes(tok));
      })
      .slice(0, limit);
  };

  try {
    const response = await fetchImpl(url, buildFetchInit());
    if (!response.ok) {
      throw new Error(`CPSC API returned HTTP ${response.status}`);
    }
    const payload = await response.json();
    const rawList = Array.isArray(payload) ? payload : [];
    const normalized = rawList.map(normalizeCpscRecall);
    return {
      records: filterNormalized(normalized),
      dataSource: "live",
      totalFetched: normalized.length,
      fetchedAt: new Date().toISOString()
    };
  } catch (err) {
    const fallback = FALLBACK_RECALLS.filter((r) => r.source === "CPSC");
    return {
      records: filterNormalized(fallback),
      dataSource: "cached-fallback",
      warning: err instanceof Error ? err.message : "CPSC request failed; using cached snapshot.",
      fetchedAt: new Date().toISOString()
    };
  }
}

/**
 * 批量并发拉取台账内所有车辆与设备资产的实时召回，并按 id 去重
 */
export async function fetchAllRecallsForAssets(
  assets,
  { fetchImpl = fetch, recallDateStart = "2026-01-01" } = {}
) {
  const safeAssets = Array.isArray(assets) ? assets : [];
  const vehicleQueries = new Map();
  const equipmentKeywords = new Set();

  for (const asset of safeAssets) {
    if (asset.kind === "vehicle" && asset.make && asset.model && asset.modelYear) {
      const key = `${normalizeToken(asset.make)}|${normalizeToken(asset.model)}|${asset.modelYear}`;
      if (!vehicleQueries.has(key)) {
        vehicleQueries.set(key, {
          make: asset.make,
          model: asset.model,
          modelYear: asset.modelYear
        });
      }
    } else if (asset.kind === "equipment") {
      if (Array.isArray(asset.keywords)) {
        for (const kw of asset.keywords) equipmentKeywords.add(String(kw));
      }
      if (asset.make) equipmentKeywords.add(String(asset.make));
    }
  }

  const nhtsaPromises = [...vehicleQueries.values()].map((q) => fetchNhtsaRecalls(q, fetchImpl));
  const cpscPromise =
    equipmentKeywords.size > 0
      ? fetchCpscRecalls(
          { query: [...equipmentKeywords].join(" "), recallDateStart, limit: 30 },
          fetchImpl
        )
      : Promise.resolve({ records: [], dataSource: "skipped" });

  const [nhtsaResults, cpscResult] = await Promise.all([Promise.all(nhtsaPromises), cpscPromise]);

  const deduped = new Map();
  let liveFeeds = 0;
  let fallbackFeeds = 0;
  const warnings = [];

  for (const res of [...nhtsaResults, cpscResult]) {
    if (res.dataSource === "live") liveFeeds += 1;
    if (res.dataSource === "cached-fallback") {
      fallbackFeeds += 1;
      if (res.warning) warnings.push(res.warning);
    }
    for (const rec of res.records || []) {
      if (!deduped.has(rec.id)) {
        deduped.set(rec.id, rec);
      }
    }
  }

  return {
    records: [...deduped.values()],
    dataSourceSummary: {
      liveFeeds,
      fallbackFeeds,
      mode: fallbackFeeds === 0 ? "live" : liveFeeds > 0 ? "hybrid" : "cached-fallback",
      warnings
    },
    fetchedAt: new Date().toISOString()
  };
}
