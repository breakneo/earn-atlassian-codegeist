import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  DEMO_ASSETS,
  FALLBACK_RECALLS,
  buildDispatchPlaybook,
  computeEvidenceDigest,
  evaluateRecallRisk,
  extractContextEntities,
  fetchNhtsaRecalls,
  isValidVin,
  matchAssetsAgainstRecalls
} from "../packages/core/src/index.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

test("isValidVin enforces 17-char standard and rejects I, O, Q", () => {
  assert.equal(isValidVin("1FTFW1E84RFA00001"), true);
  assert.equal(isValidVin(" 1ftfw1e84rfa00001 "), true);
  assert.equal(isValidVin("1FTFW1E84RFA0000I"), false);
  assert.equal(isValidVin("1FTFW1E84RFA0000O"), false);
  assert.equal(isValidVin("1FTFW1E84RFA0000Q"), false);
  assert.equal(isValidVin("SHORTVIN"), false);
});

test("evaluateRecallRisk computes deterministic scores, SLAs, and flags", () => {
  const doNotDrive = evaluateRecallRisk(
    {
      source: "NHTSA",
      component: "ELECTRICAL SYSTEM:BATTERY THERMAL",
      summary: "Thermal runaway fire risk",
      consequence: "Fire hazard",
      parkIt: true,
      parkOutSide: true,
      overTheAirUpdate: false
    },
    { criticality: "critical" }
  );
  // 35 + 45 + 35 + 15 + 10 = 140 -> clamped to 100
  assert.equal(doNotDrive.score, 100);
  assert.equal(doNotDrive.tier, "CRITICAL");
  assert.equal(doNotDrive.slaHours, 24);
  assert.ok(doNotDrive.mandatoryFlags.includes("DO_NOT_DRIVE"));
  assert.ok(doNotDrive.mandatoryFlags.includes("PARK_OUTSIDE"));

  const otaRecall = evaluateRecallRisk(
    {
      source: "NHTSA",
      component: "SOFTWARE:CHIME",
      summary: "Minor UI chime delay",
      consequence: "Delayed audio alert",
      parkIt: false,
      parkOutSide: false,
      overTheAirUpdate: true
    },
    { criticality: "medium" }
  );
  // 35 - 20 = 15 -> LOW
  assert.equal(otaRecall.score, 15);
  assert.equal(otaRecall.tier, "LOW");
  assert.ok(otaRecall.mandatoryFlags.includes("OTA_ELIGIBLE"));
});

test("matchAssetsAgainstRecalls pairs vehicles & equipment deterministically and sorts descending", () => {
  const { matches, summary } = matchAssetsAgainstRecalls(DEMO_ASSETS, FALLBACK_RECALLS);
  assert.equal(summary.totalAssets, 5);
  assert.equal(summary.totalMatches, 5);
  assert.equal(summary.doNotDriveCount, 1);
  assert.ok(summary.parkOutsideCount >= 2);
  assert.equal(summary.otaEligibleCount, 1);

  for (let i = 1; i < matches.length; i += 1) {
    assert.ok(matches[i - 1].risk.score >= matches[i].risk.score);
  }
});

test("computeEvidenceDigest and buildDispatchPlaybook produce deterministic SHA-256 outputs", async () => {
  const d1 = await computeEvidenceDigest({ b: 2, a: 1, nested: { y: 9, x: 8 } });
  const d2 = await computeEvidenceDigest({ nested: { x: 8, y: 9 }, a: 1, b: 2 });
  assert.equal(d1, d2);
  assert.match(d1, /^[a-f0-9]{64}$/);

  const { matches } = matchAssetsAgainstRecalls(DEMO_ASSETS, FALLBACK_RECALLS);
  const playbook = await buildDispatchPlaybook(matches[0], {
    issueKey: "FLEET-101",
    generatedAt: "2026-11-30T12:00:00.000Z"
  });
  assert.match(playbook.digest, /^[a-f0-9]{64}$/);
  assert.ok(playbook.markdown.includes("RecallDispatch Playbook"));
  assert.ok(playbook.markdown.includes(playbook.digest));
});

test("extractContextEntities extracts VINs, campaign numbers, vehicles, and CPSC keywords", () => {
  const parsed = extractContextEntities(
    "Investigate VIN 1FTFW1E84RFA00001 on our 2024 Ford F-150 for NHTSA 24V329000 and lithium battery pack in bay 2."
  );
  assert.deepEqual(parsed.vins, ["1FTFW1E84RFA00001"]);
  assert.deepEqual(parsed.campaignNumbers, ["24V329000"]);
  assert.equal(parsed.vehicles[0].make, "FORD");
  assert.equal(parsed.vehicles[0].modelYear, 2024);
  assert.ok(parsed.cpscKeywords.includes("lithium"));
  assert.ok(parsed.cpscKeywords.includes("battery"));
});

test("fetchNhtsaRecalls treats NHTSA 400 No results as live empty rather than error fallback", async () => {
  const mockFetch = async () =>
    new Response(
      JSON.stringify({ Count: 0, Message: "Results returned successfully. No results found." }),
      { status: 400, headers: { "content-type": "application/json" } }
    );
  const res = await fetchNhtsaRecalls({ make: "FORD", model: "F-150", modelYear: 2024 }, mockFetch);
  assert.equal(res.dataSource, "live");
  assert.deepEqual(res.records, []);
});

test("synced core bundles in forge-app and remote-agent match packages/core/src identically", () => {
  const srcDir = path.join(rootDir, "packages", "core", "src");
  const files = fs.readdirSync(srcDir).filter((f) => f.endsWith(".js"));
  assert.ok(files.length >= 4);

  for (const targetRel of ["apps/forge-app/src/core", "apps/remote-agent/src/core"]) {
    for (const file of files) {
      const a = fs.readFileSync(path.join(srcDir, file), "utf8");
      const b = fs.readFileSync(path.join(rootDir, targetRel, file), "utf8");
      assert.equal(b, a, `Drift detected at ${targetRel}/${file}`);
    }
  }
});

test("matchAssetsAgainstRecalls filters consumer toy CPSC recalls from industrial equipment while keeping real power/tool recalls", () => {
  const equipmentAsset = {
    id: "equip-test",
    kind: "equipment",
    name: "Substation Portable Lithium Power Station Units",
    keywords: ["lithium", "battery", "power"],
    make: "FieldPower",
    criticality: "critical"
  };
  const { matches } = matchAssetsAgainstRecalls([equipmentAsset], [
    {
      id: "CPSC-26766",
      source: "CPSC",
      campaignNumber: "26766",
      manufacturer: "ZMC Group",
      component: "Light-Up Children's Toys",
      model: "Light-Up Children's Toys",
      summary: "Battery-operated light-up toys including foam sticks and headbands.",
      remedy: "Stop using toys.",
      parkIt: false,
      parkOutSide: true
    },
    {
      id: "CPSC-26792",
      source: "CPSC",
      campaignNumber: "26792",
      manufacturer: "NEWDERY",
      component: "Lithium Power Banks",
      model: "NEWDERY power banks",
      summary: "Rechargeable lithium-ion battery power bank overheating fire hazard.",
      remedy: "Replace unit.",
      parkIt: false,
      parkOutSide: true
    }
  ]);

  assert.equal(matches.length, 1);
  assert.equal(matches[0].recall.campaignNumber, "26792");
});
