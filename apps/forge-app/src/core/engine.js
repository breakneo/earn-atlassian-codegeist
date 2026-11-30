// RecallDispatch 确定性风险评估、资产匹配、证据摘要与现场处置包生成引擎
// 使用 Web Crypto API (crypto.subtle)，原生兼容 Node 24 与 Cloudflare Workers

import { isValidVin, normalizeToken } from "./providers.js";

const SAFETY_CRITICAL_PATTERN =
  /steering|brake|air\s*bag|fuel|battery|thermal|fire|electric|crash|seat\s*belt|suspension|axle|lithium|explosion|shock/i;

/**
 * 确定性 0-100 风险评分与 SLA 判定引擎（不依赖大模型猜测）
 */
export function evaluateRecallRisk(recall, asset = {}) {
  let score = 35;
  const breakdown = [{ factor: "Base published safety recall", delta: 35 }];
  const mandatoryFlags = [];

  if (recall?.parkIt === true) {
    score += 45;
    breakdown.push({ factor: "NHTSA Do-Not-Drive directive (parkIt=true)", delta: 45 });
    mandatoryFlags.push("DO_NOT_DRIVE");
  }

  if (recall?.parkOutSide === true) {
    score += 35;
    breakdown.push({ factor: "Outdoor isolation / fire risk (parkOutSide=true)", delta: 35 });
    mandatoryFlags.push("PARK_OUTSIDE");
  }

  if (recall?.overTheAirUpdate === true) {
    score -= 20;
    breakdown.push({ factor: "Over-the-air (OTA) software remediation available", delta: -20 });
    mandatoryFlags.push("OTA_ELIGIBLE");
  } else if (recall?.source === "NHTSA") {
    mandatoryFlags.push("PHYSICAL_REMEDY_REQUIRED");
  }

  const combinedText = `${recall?.component || ""} ${recall?.consequence || ""} ${recall?.summary || ""}`;
  if (SAFETY_CRITICAL_PATTERN.test(combinedText)) {
    score += 15;
    breakdown.push({ factor: "Safety-critical subsystem / thermal hazard", delta: 15 });
    mandatoryFlags.push("SAFETY_CRITICAL_SUBSYSTEM");
  }

  const criticality = String(asset?.criticality || "").toLowerCase();
  if (criticality === "critical") {
    score += 10;
    breakdown.push({ factor: "Critical operational asset tier", delta: 10 });
  } else if (criticality === "high") {
    score += 5;
    breakdown.push({ factor: "High operational asset tier", delta: 5 });
  }

  score = Math.max(0, Math.min(100, score));

  let tier = "LOW";
  let slaHours = 720;
  let slaLabel = "30d Routine Window";
  let lozengeAppearance = "default";

  if (score >= 80) {
    tier = "CRITICAL";
    slaHours = 24;
    slaLabel = "24h Immediate Lockdown";
    lozengeAppearance = "removed";
  } else if (score >= 60) {
    tier = "HIGH";
    slaHours = 72;
    slaLabel = "72h Priority Service";
    lozengeAppearance = "moved";
  } else if (score >= 35) {
    tier = "MEDIUM";
    slaHours = 336;
    slaLabel = "14d Scheduled Dispatch";
    lozengeAppearance = "inprogress";
  }

  return {
    score,
    tier,
    slaHours,
    slaLabel,
    lozengeAppearance,
    mandatoryFlags,
    breakdown
  };
}

function makesMatch(assetMake, recallMake, recallManufacturer) {
  const a = normalizeToken(assetMake);
  const r = normalizeToken(recallMake);
  const m = normalizeToken(recallManufacturer);
  if (!a) return false;
  return r === a || r.includes(a) || a.includes(r) || m.includes(a);
}

function modelsMatch(assetModel, recallModel) {
  const a = normalizeToken(assetModel);
  const r = normalizeToken(recallModel);
  if (!a || !r) return false;
  return a === r || r.includes(a) || a.includes(r);
}

const CONSUMER_EQUIPMENT_NOISE_RE =
  /\b(toy|toys|children'?s|infant|baby|toddler|stroller|crib|plush|doll|pacifier|playset|headband|foam stick|activity board|reclining chair|stuffed animal|costume|jewelry|balloon)\b/i;

function recallAppliesToAsset(asset, recall) {
  if (!asset || !recall) return false;

  if (asset.kind === "vehicle") {
    if (recall.source !== "NHTSA") return false;
    const yearMatches =
      !recall.modelYear || !asset.modelYear || Number(recall.modelYear) === Number(asset.modelYear);
    return (
      yearMatches &&
      makesMatch(asset.make, recall.make, recall.manufacturer) &&
      modelsMatch(asset.model, recall.model)
    );
  }

  if (asset.kind === "equipment") {
    if (recall.source !== "CPSC") return false;
    const haystack = `${recall.component || ""} ${recall.model || ""} ${recall.summary || ""} ${
      recall.manufacturer || ""
    }`.toLowerCase();
    const keywords = Array.isArray(asset.keywords) ? asset.keywords : [];
    const noiseMatch = haystack.match(CONSUMER_EQUIPMENT_NOISE_RE);
    if (noiseMatch) {
      const explicitNoiseKeyword = keywords.some((kw) =>
        CONSUMER_EQUIPMENT_NOISE_RE.test(String(kw))
      );
      if (!explicitNoiseKeyword) return false;
    }
    const hitKeyword = keywords.some((kw) => haystack.includes(String(kw).toLowerCase()));
    const hitBrand = asset.make && haystack.includes(String(asset.make).toLowerCase());
    return Boolean(hitKeyword || hitBrand);
  }

  return false;
}

/**
 * 将资产台账与实时召回记录进行确定性匹配并生成统计汇总
 */
export function matchAssetsAgainstRecalls(assets, recalls) {
  const safeAssets = Array.isArray(assets) ? assets : [];
  const safeRecalls = Array.isArray(recalls) ? recalls : [];
  const matches = [];
  const affectedAssetIds = new Set();

  for (const asset of safeAssets) {
    for (const recall of safeRecalls) {
      if (!recallAppliesToAsset(asset, recall)) continue;
      const risk = evaluateRecallRisk(recall, asset);
      affectedAssetIds.add(asset.id);
      matches.push({
        matchId: `${asset.id}::${recall.id}`,
        asset,
        recall,
        risk
      });
    }
  }

  matches.sort((a, b) => b.risk.score - a.risk.score || a.matchId.localeCompare(b.matchId));

  const summary = {
    totalAssets: safeAssets.length,
    affectedAssets: affectedAssetIds.size,
    totalMatches: matches.length,
    criticalCount: matches.filter((m) => m.risk.tier === "CRITICAL").length,
    highCount: matches.filter((m) => m.risk.tier === "HIGH").length,
    doNotDriveCount: matches.filter((m) => m.recall.parkIt === true).length,
    parkOutsideCount: matches.filter((m) => m.recall.parkOutSide === true).length,
    otaEligibleCount: matches.filter((m) => m.recall.overTheAirUpdate === true).length
  };

  return { matches, summary };
}

/**
 * 递归规范化 JSON 键顺序，保障跨环境哈希完全一致
 */
export function canonicalizeJson(value) {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalizeJson(item)).join(",")}]`;
  }
  const keys = Object.keys(value).sort();
  const pairs = keys
    .filter((k) => value[k] !== undefined)
    .map((k) => `${JSON.stringify(k)}:${canonicalizeJson(value[k])}`);
  return `{${pairs.join(",")}}`;
}

/**
 * 使用 Web Crypto SHA-256 生成不可篡改处置证据指纹
 */
export async function computeEvidenceDigest(payload) {
  const canonical = canonicalizeJson(payload);
  const bytes = new TextEncoder().encode(canonical);
  const hashBuffer = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * 为单条资产-召回匹配生成结构化英文处置 Playbook 与 SHA-256 证据指纹
 */
export async function buildDispatchPlaybook(match, issueContext = {}) {
  const { asset, recall, risk } = match;
  const generatedAt = issueContext.generatedAt || new Date().toISOString();

  const immediateDirectives = [];
  if (recall.parkIt) {
    immediateDirectives.push("STOP OPERATION IMMEDIATELY — NHTSA DO NOT DRIVE directive active.");
  }
  if (recall.parkOutSide) {
    immediateDirectives.push("ISOLATE OUTDOORS — Park/store at least 50 ft away from structures and charging bays.");
  }
  if (recall.overTheAirUpdate) {
    immediateDirectives.push("QUEUE OTA UPDATE — Verify vehicle telemetry and deploy manufacturer OTA patch within SLA.");
  }
  if (immediateDirectives.length === 0) {
    immediateDirectives.push("SCHEDULE SERVICE — Keep under operational monitoring and book authorized remedy within SLA.");
  }

  const checklist = [
    `Verify asset identifier (${asset.vin || asset.model || asset.id}) at ${asset.location || "assigned site"}`,
    recall.parkIt ? "Tag unit Out-of-Service in fleet dispatch log" : "Confirm current operator briefing",
    recall.overTheAirUpdate
      ? "Trigger OTA firmware check and capture post-update version screenshot"
      : `Book certified remedy against ${recall.source} Campaign ${recall.campaignNumber}`,
    "Attach post-remedy receipt/work-order confirmation to close compliance loop"
  ];

  const evidencePayload = {
    issueKey: issueContext.issueKey || "UNLINKED",
    assetId: asset.id,
    vin: asset.vin || null,
    source: recall.source,
    campaignNumber: recall.campaignNumber,
    riskScore: risk.score,
    riskTier: risk.tier,
    mandatoryFlags: risk.mandatoryFlags,
    generatedAt
  };
  const digest = await computeEvidenceDigest(evidencePayload);

  const claimDraft = [
    `Subject: Recall Remedy & Warranty Claim Request — ${recall.source} #${recall.campaignNumber}`,
    `Manufacturer / Vendor: ${recall.manufacturer}`,
    `Affected Asset: ${asset.name}${asset.vin ? ` (VIN: ${asset.vin})` : ""}`,
    `Location / Custodian: ${asset.location || "Operations Site"} (${asset.owner || "Operations"})`,
    `Requested Action: Expedited parts/service scheduling under ${risk.slaLabel} SLA. Official remedy: ${recall.remedy}`,
    `Audit Reference SHA-256: ${digest}`
  ].join("\n");

  const markdown = [
    `### RecallDispatch Playbook — ${recall.source} \`${recall.campaignNumber}\``,
    "",
    `- **Asset**: ${asset.name}${asset.vin ? ` (\`${asset.vin}\`)` : ""}`,
    `- **Risk Verdict**: **${risk.tier} (${risk.score}/100)** | **SLA**: \`${risk.slaLabel}\``,
    `- **Component**: ${recall.component}`,
    `- **Mandatory Flags**: ${risk.mandatoryFlags.length ? risk.mandatoryFlags.map((f) => `\`${f}\``).join(", ") : "None"}`,
    "",
    "#### Immediate Safety Directives",
    ...immediateDirectives.map((d) => `- ${d}`),
    "",
    "#### Field Execution Checklist",
    ...checklist.map((item) => `- [ ] ${item}`),
    "",
    "#### Official Consequence & Remedy",
    `- **Consequence**: ${recall.consequence || "Safety defect reported."}`,
    `- **Remedy**: ${recall.remedy || "Follow manufacturer instructions."}`,
    `- **Reference**: ${recall.sourceUrl}`,
    "",
    "#### OEM / Vendor Claim Draft",
    "```text",
    claimDraft,
    "```",
    "",
    `> Tamper-Evident Evidence Digest (SHA-256): \`${digest}\`\n\n`
  ].join("\n");

  return {
    digest,
    generatedAt,
    verdict: `${risk.tier} (${risk.score}/100)`,
    slaLabel: risk.slaLabel,
    immediateDirectives,
    checklist,
    remedySteps: recall.remedy,
    claimDraft,
    markdown
  };
}

const KNOWN_MAKES = [
  "Ford",
  "Tesla",
  "Toyota",
  "Chevrolet",
  "GMC",
  "Ram",
  "Rivian",
  "Volvo",
  "Mercedes",
  "BMW",
  "Honda",
  "Nissan",
  "Hyundai",
  "Kia",
  "Freightliner",
  "Kenworth",
  "Peterbilt"
];

const CPSC_TRIGGER_KEYWORDS = [
  "lithium",
  "battery",
  "charger",
  "power station",
  "forklift",
  "saw",
  "heater",
  "generator",
  "helmet",
  "ladder",
  "medical",
  "pump",
  "extinguisher"
];

/**
 * 从 Jira 工单或对话文本中提取 VIN、召回编号、车型年份与设备关键词
 */
export function extractContextEntities(text) {
  const raw = String(text ?? "");

  const vinMatches = raw.toUpperCase().match(/\b[A-HJ-NPR-Z0-9]{17}\b/g) || [];
  const vins = [...new Set(vinMatches.filter((candidate) => isValidVin(candidate)))];

  const campaignMatches = raw.toUpperCase().match(/\b\d{2}[VECT]\d{6}\b|\b\d{2}-\d{3}\b/g) || [];
  const campaignNumbers = [...new Set(campaignMatches)];

  const vehicles = [];
  const makeAlternation = KNOWN_MAKES.join("|");
  const vehicleRegex = new RegExp(
    `\\b(20\\d{2})\\s+(${makeAlternation})\\s+([A-Za-z0-9-]+(?:\\s+Y|\\s+3|\\s+X|\\s+S|\\s+1500|\\s+2500|\\s+3500)?)\\b`,
    "gi"
  );
  const seenVehicles = new Set();
  for (const m of raw.matchAll(vehicleRegex)) {
    const modelYear = Number(m[1]);
    const make = m[2].toUpperCase();
    const model = m[3].trim();
    const key = `${modelYear}|${make}|${model.toUpperCase()}`;
    if (!seenVehicles.has(key)) {
      seenVehicles.add(key);
      vehicles.push({ modelYear, make, model });
    }
  }

  const lower = raw.toLowerCase();
  const cpscKeywords = CPSC_TRIGGER_KEYWORDS.filter((kw) => lower.includes(kw));

  return {
    vins,
    campaignNumbers,
    vehicles,
    cpscKeywords
  };
}
