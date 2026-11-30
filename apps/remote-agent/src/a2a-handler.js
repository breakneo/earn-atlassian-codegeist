// RecallDispatch A2A 1.0 JSON-RPC 2.0 + SSE Streaming 协议处理器
// 严格遵循 Atlassian Jira rovo:agentConnector 兼容约束：
// 1) Polling 模式先建立初始 working 状态再推进到 completed，避免 Jira HTTP 500
// 2) Streaming 模式输出标准 SSE，折叠块只使用 <details>（禁止 <details open>）
// 3) 支持从 Jira invocationContext 提取工单上下文并按需通过转发的 user token 读写 Jira REST API

import {
  DEMO_ASSETS,
  buildDispatchPlaybook,
  decodeVin,
  extractContextEntities,
  fetchAllRecallsForAssets,
  fetchCpscRecalls,
  fetchNhtsaRecalls,
  matchAssetsAgainstRecalls
} from "./core/index.js";

function nowIso() {
  return new Date().toISOString();
}

function makeAgentMessage(taskId, contextId, text) {
  return {
    role: "ROLE_AGENT",
    parts: text ? [{ text, mediaType: "text/markdown", metadata: {} }] : [],
    messageId: globalThis.crypto.randomUUID(),
    taskId,
    contextId,
    metadata: {},
    extensions: [],
    referenceTaskIds: []
  };
}

function makeArtifact(artifactId, name, description, text) {
  return {
    artifactId,
    name,
    description,
    parts: [{ text, mediaType: "text/markdown", metadata: {} }],
    metadata: {},
    extensions: []
  };
}

function extractRequestParts(message) {
  const parts = Array.isArray(message?.parts) ? message.parts : [];
  const textChunks = [];
  let invocationContext = null;

  for (const part of parts) {
    if (typeof part?.text === "string" && part.text.trim()) {
      textChunks.push(part.text.trim());
    } else if (typeof part?.content?.value === "string" && part.content.value.trim()) {
      textChunks.push(part.content.value.trim());
    }
    const dataObj = part?.data || part?.content?.data;
    if (dataObj && typeof dataObj === "object") {
      if (dataObj.invocationContext && typeof dataObj.invocationContext === "object") {
        invocationContext = dataObj.invocationContext;
      } else if (dataObj.workItem || dataObj.workItemId) {
        invocationContext = dataObj;
      }
    }
  }

  return {
    promptText: textChunks.join("\n").trim(),
    invocationContext
  };
}

function extractAdfText(node) {
  if (!node || typeof node !== "object") return "";
  if (typeof node.text === "string") return node.text;
  if (Array.isArray(node.content)) {
    return node.content.map(extractAdfText).filter(Boolean).join(" ");
  }
  return "";
}

async function maybeFetchJiraIssueText(invocationContext, authContext, fetchImpl) {
  const issueId = invocationContext?.workItem?.id || invocationContext?.workItemId;
  const apiBaseUrl = authContext?.fitClaims?.app?.apiBaseUrl || authContext?.fitClaims?.app?.apiBaseURL;
  const userToken = authContext?.userToken;
  if (!issueId || !apiBaseUrl || !userToken) return null;

  try {
    const target = new URL(`/rest/api/3/issue/${encodeURIComponent(issueId)}`, apiBaseUrl).toString();
    const res = await fetchImpl(target, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${userToken}`,
        Accept: "application/json"
      }
    });
    if (!res.ok) return null;
    const issue = await res.json();
    const summary = issue?.fields?.summary || "";
    const desc =
      typeof issue?.fields?.description === "string"
        ? issue.fields.description
        : extractAdfText(issue?.fields?.description);
    return {
      issueKey: issue?.key || issueId,
      text: `${summary}\n${desc}`.trim()
    };
  } catch {
    return null;
  }
}

async function maybePostJiraSummaryComment(
  invocationContext,
  authContext,
  summaryLine,
  digest,
  fetchImpl
) {
  const issueId = invocationContext?.workItem?.id || invocationContext?.workItemId;
  const apiBaseUrl = authContext?.fitClaims?.app?.apiBaseUrl || authContext?.fitClaims?.app?.apiBaseURL;
  const userToken = authContext?.userToken;
  if (!issueId || !apiBaseUrl || !userToken) return { posted: false };

  try {
    const target = new URL(`/rest/api/3/issue/${encodeURIComponent(issueId)}/comment`, apiBaseUrl).toString();
    const res = await fetchImpl(target, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${userToken}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        body: {
          type: "doc",
          version: 1,
          content: [
            {
              type: "paragraph",
              content: [
                { type: "text", text: `RecallDispatch Agent: ${summaryLine}` }
              ]
            },
            {
              type: "paragraph",
              content: [
                { type: "text", text: `Evidence Digest (SHA-256): ${digest}` }
              ]
            }
          ]
        }
      })
    });
    return { posted: res.ok, status: res.status };
  } catch {
    return { posted: false };
  }
}

function buildCollapsedDetails(summaryTitle, lines) {
  // Atlassian 官方明确说明仅支持 <details>，不支持 <details open>
  return [
    "<details>",
    "",
    `<summary>${summaryTitle}</summary>`,
    "",
    ...lines,
    "",
    "</details>"
  ].join("\n");
}

function normalizeMethodName(method) {
  const map = {
    SendMessage: "SendMessage",
    "message/send": "SendMessage",
    SendStreamingMessage: "SendStreamingMessage",
    "message/stream": "SendStreamingMessage",
    GetTask: "GetTask",
    "tasks/get": "GetTask",
    CancelTask: "CancelTask",
    "tasks/cancel": "CancelTask",
    SubscribeToTask: "SubscribeToTask",
    "tasks/resubscribe": "SubscribeToTask"
  };
  return map[method] || null;
}

/**
 * 创建 A2A 1.0 请求处理器
 */
export function createA2aHandler({
  fetchImpl = fetch,
  taskStore = new Map(),
  enableJiraWriteback = false,
  logger = console
} = {}) {
  async function runRecallInvestigation({ taskId, contextId, promptText, invocationContext, authContext, emit }) {
    const issueKey = invocationContext?.workItem?.id || invocationContext?.workItemId || "UNLINKED";
    const startMsg = `Accepted recall investigation for **${issueKey}**. Parsing VINs, vehicle models, and equipment identifiers...`;
    await emit("working", startMsg);

    const jiraContext = await maybeFetchJiraIssueText(invocationContext, authContext, fetchImpl);
    const combinedText = [promptText, jiraContext?.text || ""].filter(Boolean).join("\n");
    const entities = extractContextEntities(combinedText);

    const targetAssets = [];
    const lookupTrace = [];

    // 1. 解码提取到的 17 位 VIN
    for (const vin of entities.vins) {
      const decoded = await decodeVin(vin, fetchImpl);
      if (decoded.ok) {
        targetAssets.push({
          id: `vin-${vin}`,
          kind: "vehicle",
          name: `${decoded.modelYear || ""} ${decoded.make} ${decoded.model} (${vin})`.trim(),
          vin,
          make: decoded.make,
          model: decoded.model,
          modelYear: decoded.modelYear,
          criticality: "critical",
          location: `Jira Issue ${issueKey}`,
          owner: "Assigned Fleet Unit"
        });
        lookupTrace.push(
          `- **NHTSA vPIC VIN Decode** \`${vin}\` -> \`${decoded.modelYear} ${decoded.make} ${decoded.model}\` (${decoded.bodyClass || decoded.vehicleType || "Vehicle"})`
        );
      } else {
        lookupTrace.push(`- **NHTSA vPIC VIN Decode** \`${vin}\` -> ${decoded.error}`);
      }
    }

    // 2. 添加显式识别到的年份+车型
    for (const v of entities.vehicles) {
      const alreadyExists = targetAssets.some(
        (a) =>
          a.kind === "vehicle" &&
          a.make.toUpperCase() === v.make.toUpperCase() &&
          a.model.toUpperCase() === v.model.toUpperCase() &&
          Number(a.modelYear) === Number(v.modelYear)
      );
      if (!alreadyExists) {
        targetAssets.push({
          id: `veh-${v.modelYear}-${v.make}-${v.model}`.toLowerCase().replace(/\s+/g, "-"),
          kind: "vehicle",
          name: `${v.modelYear} ${v.make} ${v.model}`,
          make: v.make,
          model: v.model,
          modelYear: v.modelYear,
          criticality: "high",
          location: `Jira Issue ${issueKey}`,
          owner: "Fleet Operations"
        });
        lookupTrace.push(`- **Parsed Vehicle Spec** -> \`${v.modelYear} ${v.make} ${v.model}\``);
      }
    }

    // 3. 若未指定明确目标，默认扫描已预置的 5 条典型工业/车队资产台账
    if (targetAssets.length === 0 && entities.cpscKeywords.length === 0) {
      targetAssets.push(...DEMO_ASSETS);
      lookupTrace.push(
        `- **No explicit VIN/model in prompt** -> scanning default 5-asset Fleet & Facility ledger (NHTSA + CPSC).`
      );
    } else if (entities.cpscKeywords.length > 0) {
      targetAssets.push({
        id: `equip-${entities.cpscKeywords[0]}`,
        kind: "equipment",
        name: `Facility Equipment (${entities.cpscKeywords.join(", ")})`,
        keywords: entities.cpscKeywords,
        make: "Equipment",
        model: entities.cpscKeywords[0],
        criticality: "high",
        location: `Jira Issue ${issueKey}`,
        owner: "Facilities Operations"
      });
      lookupTrace.push(`- **Parsed CPSC Equipment Keywords** -> \`${entities.cpscKeywords.join(", ")}\``);
    }

    // 4. 查询 NHTSA / CPSC 官方实时数据
    const recallResult = await fetchAllRecallsForAssets(targetAssets, { fetchImpl });
    let allRecords = [...recallResult.records];

    if (entities.cpscKeywords.length > 0 && allRecords.every((r) => r.source !== "CPSC")) {
      const cpscExtra = await fetchCpscRecalls({ query: entities.cpscKeywords.join(" "), limit: 10 }, fetchImpl);
      allRecords = [...allRecords, ...cpscExtra.records];
    }

    // 如遇精确 VIN 查 NHTSA 恰好 0 召回，补充显式查询记录
    if (targetAssets.some((a) => a.kind === "vehicle") && allRecords.length === 0) {
      const firstVeh = targetAssets.find((a) => a.kind === "vehicle");
      const probe = await fetchNhtsaRecalls(firstVeh, fetchImpl);
      allRecords = [...probe.records];
    }

    lookupTrace.push(
      `- **Regulatory Feeds** -> fetched **${allRecords.length}** unique recall bulletin(s) (mode: \`${recallResult.dataSourceSummary.mode}\`).`
    );

    await emit(
      "working",
      buildCollapsedDetails("Regulatory API Lookup Trace (NHTSA vPIC / NHTSA Recalls / CPSC)", lookupTrace)
    );

    // 5. 确定性风险打分与匹配
    const { matches, summary } = matchAssetsAgainstRecalls(targetAssets, allRecords);

    if (matches.length === 0) {
      const cleanLines = [
        `No active NHTSA or CPSC safety recalls matched the inspected asset(s) for **${issueKey}**.`,
        "",
        `- **Inspected Assets**: ${targetAssets.map((a) => a.name).join("; ")}`,
        `- **Data Source Mode**: \`${recallResult.dataSourceSummary.mode}\``,
        "- **Verdict**: **CLEAR (0/100)** — Safe for normal dispatch."
      ];
      const artifact = makeArtifact(
        `clear-report-${taskId}`,
        "Recall Clearance Report",
        "Zero active recalls matched inspected assets",
        cleanLines.join("\n")
      );
      await emit("artifact", artifact);
      await emit(
        "completed",
        `Verification complete for **${issueKey}**: **0 active recalls** matched across ${targetAssets.length} asset(s). Safe to proceed.`
      );
      return;
    }

    const topMatch = matches[0];
    const playbook = await buildDispatchPlaybook(topMatch, {
      issueKey: jiraContext?.issueKey || issueKey
    });

    const matrixLines = matches.slice(0, 5).map(
      (m, idx) =>
        `${idx + 1}. **${m.risk.tier} (${m.risk.score}/100)** — \`${m.recall.source} ${m.recall.campaignNumber}\` | ${
          m.asset.name
        } | SLA: \`${m.risk.slaLabel}\`${m.recall.parkIt ? " | **DO NOT DRIVE**" : ""}${
          m.recall.parkOutSide ? " | **PARK OUTSIDE**" : ""
        }`
    );

    await emit(
      "working",
      buildCollapsedDetails(
        `Deterministic Risk Assessment (${matches.length} matched recall(s), top score ${topMatch.risk.score}/100)`,
        matrixLines
      )
    );

    // 可选 Jira 回调写回（仅在真实 Forge 环境转发了 userToken 且开启回调时执行）
    if (enableJiraWriteback) {
      const cb = await maybePostJiraSummaryComment(
        invocationContext,
        authContext,
        `${topMatch.risk.tier} (${topMatch.risk.score}/100) for ${topMatch.recall.source} ${topMatch.recall.campaignNumber} — SLA: ${topMatch.risk.slaLabel}`,
        playbook.digest,
        fetchImpl
      );
      if (cb.posted) {
        logger.info?.(`[A2A] Posted recall evidence comment to Jira issue ${issueKey}`);
      }
    }

    const artifact = makeArtifact(
      `playbook-${taskId}`,
      `RecallDispatch Playbook (${topMatch.recall.campaignNumber})`,
      `Deterministic safety triage and SHA-256 audit evidence for ${topMatch.asset.name}`,
      playbook.markdown
    );
    await emit("artifact", artifact);

    const summaryHeadline = [
      `Completed recall investigation for **${jiraContext?.issueKey || issueKey}** — top risk **${topMatch.risk.tier} (${topMatch.risk.score}/100)** on **${topMatch.asset.name}**.`,
      "",
      `- **Matched Recalls**: ${summary.totalMatches} across ${summary.affectedAssets}/${summary.totalAssets} asset(s)`,
      `- **Immediate Lockdowns (\`parkIt\`)**: ${summary.doNotDriveCount} | **Outdoor Isolation (\`parkOutSide\`)**: ${summary.parkOutsideCount} | **OTA Eligible**: ${summary.otaEligibleCount}`,
      `- **Recommended Action**: ${playbook.immediateDirectives[0]}`,
      `- **Evidence SHA-256**: \`${playbook.digest}\``
    ].join("\n");

    await emit("completed", summaryHeadline);
  }

  function buildJsonRpcError(id, code, message) {
    return {
      jsonrpc: "2.0",
      id: id ?? null,
      error: { code, message }
    };
  }

  /**
   * 处理单次 A2A JSON-RPC Request，返回 Web Response
   */
  async function handleRpc(rawBodyText, authContext = {}) {
    let body;
    try {
      body = JSON.parse(rawBodyText);
    } catch {
      return new Response(JSON.stringify(buildJsonRpcError(null, -32700, "Parse error")), {
        status: 400,
        headers: { "content-type": "application/json" }
      });
    }

    if (
      !body ||
      body.jsonrpc !== "2.0" ||
      !(typeof body.id === "string" || typeof body.id === "number") ||
      typeof body.method !== "string"
    ) {
      return new Response(
        JSON.stringify(buildJsonRpcError(body?.id ?? null, -32600, "Invalid Request")),
        { status: 400, headers: { "content-type": "application/json" } }
      );
    }

    const method = normalizeMethodName(body.method);
    logger.info?.(
      JSON.stringify({
        event: "a2a.rpc",
        method: body.method,
        normalizedMethod: method,
        idType: typeof body.id,
        partsCount: Array.isArray(body.params?.message?.parts) ? body.params.message.parts.length : 0
      })
    );
    if (!method) {
      return new Response(
        JSON.stringify(buildJsonRpcError(body.id, -32601, `Method not found: ${body.method}`)),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    }

    // GetTask 查询已有任务状态
    if (method === "GetTask") {
      const taskId = body.params?.id || body.params?.taskId;
      if (!taskId || !taskStore.has(taskId)) {
        return new Response(
          JSON.stringify(buildJsonRpcError(body.id, -32602, "Task not found")),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      return new Response(
        JSON.stringify({ jsonrpc: "2.0", id: body.id, result: { task: taskStore.get(taskId) } }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    }

    // CancelTask 将任务安全置为终态 TASK_STATE_CANCELED
    if (method === "CancelTask") {
      const taskId = body.params?.id || body.params?.taskId;
      if (!taskId || !taskStore.has(taskId)) {
        return new Response(
          JSON.stringify(buildJsonRpcError(body.id, -32602, "Task not found")),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      const task = taskStore.get(taskId);
      task.canceled = true;
      task.status = {
        state: "TASK_STATE_CANCELED",
        message: makeAgentMessage(task.id, task.contextId, "Recall investigation canceled by requester."),
        timestamp: nowIso()
      };
      return new Response(
        JSON.stringify({ jsonrpc: "2.0", id: body.id, result: { task } }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    }

    // SendMessage & SendStreamingMessage 均校验 params.message
    const message = body.params?.message;
    if (!message || typeof message !== "object") {
      return new Response(
        JSON.stringify(buildJsonRpcError(body.id, -32600, "Invalid Request: params.message is required")),
        { status: 400, headers: { "content-type": "application/json" } }
      );
    }

    const taskId =
      typeof message.taskId === "string" && message.taskId.trim()
        ? message.taskId.trim()
        : globalThis.crypto.randomUUID();
    const contextId =
      typeof message.contextId === "string" && message.contextId.trim()
        ? message.contextId.trim()
        : globalThis.crypto.randomUUID();
    const { promptText, invocationContext } = extractRequestParts(message);

    // 保留初始 TASK_STATE_WORKING 记录，符合 Jira A2A 兼容不变量
    const taskRecord = {
      id: taskId,
      contextId,
      artifacts: [],
      history: [],
      metadata: {},
      canceled: false,
      status: {
        state: "TASK_STATE_WORKING",
        message: makeAgentMessage(taskId, contextId, "Task initialized."),
        timestamp: nowIso()
      }
    };
    taskStore.set(taskId, taskRecord);

    if (method === "SendMessage") {
      await runRecallInvestigation({
        taskId,
        contextId,
        promptText,
        invocationContext,
        authContext,
        emit: async (kind, payload) => {
          if (taskRecord.canceled) return;
          if (kind === "artifact") {
            taskRecord.artifacts.push(payload);
            return;
          }
          const state = kind === "completed" ? "TASK_STATE_COMPLETED" : "TASK_STATE_WORKING";
          const msg = makeAgentMessage(taskId, contextId, payload);
          taskRecord.history.push(msg);
          taskRecord.status = {
            state,
            message: msg,
            timestamp: nowIso()
          };
        }
      });

      const publicTask = {
        id: taskRecord.id,
        contextId: taskRecord.contextId,
        status: taskRecord.status,
        artifacts: taskRecord.artifacts,
        history: taskRecord.history,
        metadata: {}
      };
      return new Response(
        JSON.stringify({ jsonrpc: "2.0", id: body.id, result: { task: publicTask } }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    }

    // SendStreamingMessage / SubscribeToTask -> text/event-stream SSE
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        let emittedFirstTaskEvent = false;
        let eventsSent = 0;
        const sendSse = (resultObj) => {
          eventsSent += 1;
          const line = `data: ${JSON.stringify({ jsonrpc: "2.0", id: body.id, result: resultObj })}\n\n`;
          controller.enqueue(encoder.encode(line));
        };

        try {
          await runRecallInvestigation({
            taskId,
            contextId,
            promptText,
            invocationContext,
            authContext,
            emit: async (kind, payload) => {
              if (taskRecord.canceled) return;
              if (kind === "artifact") {
                taskRecord.artifacts.push(payload);
                sendSse({
                  artifactUpdate: {
                    taskId,
                    contextId,
                    artifact: payload,
                    append: false,
                    lastChunk: true,
                    metadata: {}
                  }
                });
                return;
              }

              const state = kind === "completed" ? "TASK_STATE_COMPLETED" : "TASK_STATE_WORKING";
              const msg = makeAgentMessage(taskId, contextId, payload);
              taskRecord.history.push(msg);
              taskRecord.status = {
                state,
                message: msg,
                timestamp: nowIso()
              };

              if (!emittedFirstTaskEvent) {
                emittedFirstTaskEvent = true;
                sendSse({
                  task: {
                    id: taskRecord.id,
                    contextId: taskRecord.contextId,
                    status: taskRecord.status,
                    artifacts: [],
                    history: [],
                    metadata: {}
                  }
                });
              } else {
                sendSse({
                  statusUpdate: {
                    taskId,
                    contextId,
                    status: taskRecord.status,
                    metadata: {}
                  }
                });
              }
            }
          });
        } catch (err) {
          logger.warn?.(`A2A stream error for ${taskId}: ${err instanceof Error ? err.message : "unknown"}`);
          const failMsg = makeAgentMessage(
            taskId,
            contextId,
            `RecallDispatch encountered an internal error: ${err instanceof Error ? err.message : "unknown"}`
          );
          taskRecord.status = {
            state: "TASK_STATE_FAILED",
            message: failMsg,
            timestamp: nowIso()
          };
          sendSse({
            statusUpdate: {
              taskId,
              contextId,
              status: taskRecord.status,
              metadata: {}
            }
          });
        } finally {
          logger.info?.(JSON.stringify({ event: "a2a.stream.done", taskId, eventsSent }));
          controller.close();
        }
      }
    });

    return new Response(stream, {
      status: 200,
      headers: {
        "content-type": "text/event-stream",
        "cache-control": "no-cache"
      }
    });
  }

  return { handleRpc, taskStore };
}
