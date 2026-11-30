// RecallDispatch Forge 后端 Resolver 与 Teamwork Graph Connector 处理器
// 1) 所有本地数据持久化走 @forge/kvs（零外部数据滞留）
// 2) 所有 Teamwork Graph 查询一律由后端 api.asUser().requestTeamworkGraph 执行（避开前端 403 Bug）
// 3) Teamwork Graph ingestion 严格检查 response.results.rejected 并返回可观测日志

import Resolver from "@forge/resolver";
import { asUser, route } from "@forge/api";
import { kvs } from "@forge/kvs";
import { graph } from "@forge/teamwork-graph";

import {
  DEMO_ASSETS,
  buildDispatchPlaybook,
  decodeVin,
  extractContextEntities,
  fetchAllRecallsForAssets,
  fetchNhtsaRecalls,
  isValidVin,
  matchAssetsAgainstRecalls
} from "./core/index.js";

const ResolverCtor = Resolver?.default || Resolver;
const resolver = new ResolverCtor();

const ASSETS_KEY = "recalldispatch:assets:v1";
const LAST_SYNC_KEY = "recalldispatch:lastSync:v1";
const CONNECTION_ID_KEY = "recalldispatch:twgConnectionId:v1";

async function loadAssets() {
  const stored = await kvs.get(ASSETS_KEY);
  return Array.isArray(stored) ? stored : [];
}

async function saveAssets(assets) {
  await kvs.set(ASSETS_KEY, assets);
  return assets;
}

async function ingestRecallsToTeamworkGraph(matches) {
  const connectionId = await kvs.get(CONNECTION_ID_KEY);
  if (!connectionId || !Array.isArray(matches) || matches.length === 0) {
    return { attempted: false, ingested: 0, rejected: 0 };
  }

  const now = new Date().toISOString();
  const seq = Date.now();
  const objects = matches.slice(0, 20).map((m) => ({
    schemaVersion: "2.0",
    id: `recall:${m.recall.id}:${m.asset.id}`,
    updateSequenceNumber: seq,
    displayName: `[${m.risk.tier} ${m.risk.score}/100] ${m.recall.source} ${m.recall.campaignNumber} — ${m.asset.name}`,
    description: `${m.recall.summary} Remedy: ${m.recall.remedy}`.slice(0, 1024),
    url: m.recall.sourceUrl || "https://www.nhtsa.gov/recalls",
    createdAt: now,
    lastUpdatedAt: now,
    permissions: {
      accessControls: [{ principals: [{ type: "EVERYONE" }] }]
    },
    "atlassian:document": {
      type: {
        category: "Safety Recall Bulletin",
        iconUrl: "https://developer.atlassian.com/platform/forge/images/icons/issue-panel-icon.svg"
      },
      byteSize: Buffer.byteLength(m.recall.summary || "", "utf8")
    }
  }));

  try {
    const response = await graph.setObjects({ connectionId, objects });
    const rejected = Array.isArray(response?.results?.rejected) ? response.results.rejected : [];
    if (rejected.length > 0) {
      console.warn("Teamwork Graph partial ingestion rejections:", JSON.stringify(rejected));
    }
    return {
      attempted: true,
      success: Boolean(response?.success),
      ingested: objects.length - rejected.length,
      rejected: rejected.length
    };
  } catch (err) {
    console.warn("Teamwork Graph ingestion skipped:", err?.message || err);
    return { attempted: true, success: false, ingested: 0, rejected: objects.length };
  }
}

async function runSyncPipeline(assets) {
  if (!assets.length) {
    const emptyState = {
      assets: [],
      matches: [],
      summary: {
        totalAssets: 0,
        affectedAssets: 0,
        totalMatches: 0,
        criticalCount: 0,
        highCount: 0,
        doNotDriveCount: 0,
        parkOutsideCount: 0,
        otaEligibleCount: 0
      },
      dataSourceSummary: { liveFeeds: 0, fallbackFeeds: 0, mode: "idle", warnings: [] },
      twgSync: { attempted: false, ingested: 0, rejected: 0 },
      syncedAt: new Date().toISOString()
    };
    await kvs.set(LAST_SYNC_KEY, emptyState);
    return emptyState;
  }

  const recallBatch = await fetchAllRecallsForAssets(assets);
  const { matches, summary } = matchAssetsAgainstRecalls(assets, recallBatch.records);
  const twgSync = await ingestRecallsToTeamworkGraph(matches);

  const state = {
    assets,
    matches,
    summary,
    dataSourceSummary: recallBatch.dataSourceSummary,
    twgSync,
    syncedAt: new Date().toISOString()
  };
  await kvs.set(LAST_SYNC_KEY, state);
  return state;
}

resolver.define("getDashboardState", async () => {
  const assets = await loadAssets();
  const cached = await kvs.get(LAST_SYNC_KEY);
  if (cached && Array.isArray(cached.assets)) {
    return cached;
  }
  return runSyncPipeline(assets);
});

resolver.define("seedDemoFleet", async () => {
  const saved = await saveAssets([...DEMO_ASSETS]);
  return runSyncPipeline(saved);
});

resolver.define("syncLiveRecalls", async () => {
  const assets = await loadAssets();
  return runSyncPipeline(assets);
});

resolver.define("addAssetByVin", async ({ payload }) => {
  const rawVin = String(payload?.vin || "").trim().toUpperCase();
  if (!isValidVin(rawVin)) {
    return { ok: false, error: "Please enter a valid 17-character VIN (excluding I, O, Q)." };
  }

  const decoded = await decodeVin(rawVin);
  if (!decoded.ok) {
    return { ok: false, error: decoded.error };
  }

  const assets = await loadAssets();
  const exists = assets.some((a) => a.vin === rawVin);
  if (!exists) {
    assets.unshift({
      id: `vin-${rawVin}`,
      kind: "vehicle",
      name: `${decoded.modelYear || ""} ${decoded.make} ${decoded.model}`.trim(),
      vin: rawVin,
      make: decoded.make,
      model: decoded.model,
      modelYear: decoded.modelYear,
      criticality: payload?.criticality || "high",
      location: payload?.location || "Field Fleet Depot",
      owner: "Fleet Maintenance"
    });
    await saveAssets(assets);
  }

  const state = await runSyncPipeline(assets);
  return { ok: true, decoded, state };
});

async function resolveProjectIssueTypeId(projectKey) {
  try {
    const res = await asUser().requestJira(route`/rest/api/3/project/${projectKey}`, {
      headers: { Accept: "application/json" }
    });
    if (!res.ok) return null;
    const project = await res.json();
    const types = Array.isArray(project?.issueTypes) ? project.issueTypes.filter((t) => !t.subtask) : [];
    const preferred =
      types.find((t) => /^(task|任务)$/i.test(t.name || "")) ||
      types.find((t) => /story|incident|request|工作/i.test(t.name || "")) ||
      types[0];
    return preferred?.id || null;
  } catch {
    return null;
  }
}

resolver.define("createDispatchIssue", async ({ payload, context }) => {
  const projectKey = context?.extension?.project?.key || payload?.projectKey;
  const match = payload?.match;
  if (!projectKey || !match?.asset || !match?.recall) {
    return { ok: false, error: "Missing Jira projectKey or recall match payload." };
  }

  const issueTypeId = await resolveProjectIssueTypeId(projectKey);
  const playbook = await buildDispatchPlaybook(match, { issueKey: `${projectKey}-NEW` });
  const titlePrefix = match.recall.parkIt ? "[DO NOT DRIVE]" : `[${match.risk.tier}]`;
  const summaryText = `${titlePrefix} ${match.recall.source} ${match.recall.campaignNumber} — ${match.asset.name}`.slice(
    0,
    240
  );

  const adfDescription = {
    type: "doc",
    version: 1,
    content: [
      {
        type: "paragraph",
        content: [
          {
            type: "text",
            text: `Risk Score: ${match.risk.score}/100 (${match.risk.tier}) | SLA: ${match.risk.slaLabel}`
          }
        ]
      },
      {
        type: "paragraph",
        content: [
          {
            type: "text",
            text: `Asset: ${match.asset.name}${match.asset.vin ? ` | VIN: ${match.asset.vin}` : ""} | Location: ${
              match.asset.location || "N/A"
            }`
          }
        ]
      },
      {
        type: "paragraph",
        content: [
          {
            type: "text",
            text: `Component: ${match.recall.component} | Immediate Action: ${playbook.immediateDirectives.join(" ")}`
          }
        ]
      },
      {
        type: "paragraph",
        content: [
          {
            type: "text",
            text: `Summary: ${match.recall.summary}`
          }
        ]
      },
      {
        type: "paragraph",
        content: [
          {
            type: "text",
            text: `Official Remedy: ${match.recall.remedy}`
          }
        ]
      },
      {
        type: "paragraph",
        content: [
          {
            type: "text",
            text: `Tamper-Evident Evidence SHA-256: ${playbook.digest}`
          }
        ]
      }
    ]
  };

  const response = await asUser().requestJira(route`/rest/api/3/issue`, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({
      fields: {
        project: { key: projectKey },
        summary: summaryText,
        issuetype: issueTypeId ? { id: issueTypeId } : { name: "Task" },
        description: adfDescription
      }
    })
  });

  if (!response.ok) {
    const errText = await response.text();
    return { ok: false, error: `Failed to create Jira issue (${response.status}): ${errText.slice(0, 200)}` };
  }

  const created = await response.json();
  return { ok: true, issueKey: created.key, digest: playbook.digest };
});

function extractTextFromAdf(node) {
  if (!node || typeof node !== "object") return "";
  if (typeof node.text === "string") return node.text;
  if (Array.isArray(node.content)) {
    return node.content.map(extractTextFromAdf).filter(Boolean).join(" ");
  }
  return "";
}

async function fetchBackendTeamworkGraphContext(accountId) {
  const userClient = asUser();
  if (!accountId || typeof userClient.requestTeamworkGraph !== "function") {
    return { available: false, teamsCount: 0, note: "Teamwork Graph unavailable in current site" };
  }
  try {
    const userAri = `ari:cloud:identity::user/${accountId}`;
    const res = await userClient.requestTeamworkGraph(
      `query recallDispatchUserWork($userId: ID!) {
        atlassianUserAssignedJiraWorkItems(userId: $userId, first: 5) {
          edges {
            node {
              ... on JiraWorkItem {
                id
                title
              }
            }
          }
        }
      }`,
      { userId: userAri }
    );
    if (!res.ok) {
      return { available: false, assignedCount: 0, note: `TWG returned HTTP ${res.status}` };
    }
    const json = await res.json();
    const edges = json?.data?.atlassianUserAssignedJiraWorkItems?.edges || [];
    return {
      available: true,
      assignedCount: edges.filter((e) => e?.node).length
    };
  } catch (err) {
    return {
      available: false,
      assignedCount: 0,
      note: err?.message || "TWG query gracefully degraded"
    };
  }
}

resolver.define("getIssueRecallContext", async ({ context }) => {
  const issueKey = context?.extension?.issue?.key;
  if (!issueKey) {
    return { ok: false, error: "Missing Jira issue key in context." };
  }

  const issueRes = await asUser().requestJira(route`/rest/api/3/issue/${issueKey}?fields=summary,description,assignee`, {
    headers: { Accept: "application/json" }
  });
  if (!issueRes.ok) {
    return { ok: false, error: `Could not read issue ${issueKey} (${issueRes.status})` };
  }
  const issue = await issueRes.json();
  const fullText = `${issue?.fields?.summary || ""}\n${extractTextFromAdf(issue?.fields?.description)}`;
  const entities = extractContextEntities(fullText);

  const storedAssets = await loadAssets();
  const candidateAssets = [];

  for (const vin of entities.vins) {
    const existing = storedAssets.find((a) => a.vin === vin);
    if (existing) {
      candidateAssets.push(existing);
    } else {
      const decoded = await decodeVin(vin);
      if (decoded.ok) {
        candidateAssets.push({
          id: `issue-vin-${vin}`,
          kind: "vehicle",
          name: `${decoded.modelYear || ""} ${decoded.make} ${decoded.model}`.trim(),
          vin,
          make: decoded.make,
          model: decoded.model,
          modelYear: decoded.modelYear,
          criticality: "critical",
          location: `Referenced on ${issueKey}`,
          owner: "Ticket Assignee"
        });
      }
    }
  }

  for (const veh of entities.vehicles) {
    if (!candidateAssets.some((a) => a.make === veh.make && a.model.toUpperCase() === veh.model.toUpperCase())) {
      candidateAssets.push({
        id: `issue-veh-${veh.modelYear}-${veh.make}-${veh.model}`.toLowerCase().replace(/\s+/g, "-"),
        kind: "vehicle",
        name: `${veh.modelYear} ${veh.make} ${veh.model}`,
        make: veh.make,
        model: veh.model,
        modelYear: veh.modelYear,
        criticality: "high",
        location: `Referenced on ${issueKey}`,
        owner: "Ticket Assignee"
      });
    }
  }

  let effectiveAssets = candidateAssets;
  if (effectiveAssets.length === 0) {
    effectiveAssets = storedAssets.length ? storedAssets : DEMO_ASSETS;
  }

  const recallBatch = await fetchAllRecallsForAssets(effectiveAssets);
  let { matches } = matchAssetsAgainstRecalls(effectiveAssets, recallBatch.records);

  if (entities.campaignNumbers.length > 0 && matches.length > 0) {
    const exactCampaignMatches = matches.filter((m) =>
      entities.campaignNumbers.includes(m.recall.campaignNumber.toUpperCase())
    );
    if (exactCampaignMatches.length > 0) {
      matches = exactCampaignMatches;
    }
  }

  // 如果指定了单一 VIN 但无匹配，再精准查询一次确认无遗漏
  if (matches.length === 0 && candidateAssets.some((a) => a.kind === "vehicle")) {
    const probe = await fetchNhtsaRecalls(candidateAssets.find((a) => a.kind === "vehicle"));
    if (probe.records.length > 0) {
      matches = matchAssetsAgainstRecalls(candidateAssets, probe.records).matches;
    }
  }

  const topMatch = matches[0] || null;
  const playbook = topMatch ? await buildDispatchPlaybook(topMatch, { issueKey }) : null;
  const twgContext = await fetchBackendTeamworkGraphContext(context?.accountId);

  return {
    ok: true,
    issueKey,
    assigneeName: issue?.fields?.assignee?.displayName || "Unassigned",
    entities,
    matchesCount: matches.length,
    topMatch,
    playbook,
    twgContext,
    dataSourceSummary: recallBatch.dataSourceSummary
  };
});

export const handler = resolver.getDefinitions();

// Teamwork Graph Connector 校验回调
export async function validateConnectionFn(payload) {
  const rawKeywords = payload?.formValues?.equipmentKeywords || "lithium, battery, power";
  return {
    success: true,
    message: `Connected to public zero-key NHTSA & CPSC feeds (keywords: ${rawKeywords}).`
  };
}

// Teamwork Graph Connector 生命周期回调
export async function onConnectionChangeFn(payload) {
  const action = payload?.action;
  const connectionId = payload?.connectionId;

  if (action === "DELETED") {
    await kvs.delete(CONNECTION_ID_KEY);
    return { success: true };
  }

  if (connectionId) {
    await kvs.set(CONNECTION_ID_KEY, connectionId);
    const assets = (await loadAssets()).length ? await loadAssets() : [...DEMO_ASSETS];
    await runSyncPipeline(assets);
  }
  return { success: true };
}
