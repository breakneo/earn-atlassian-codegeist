import assert from "node:assert/strict";
import test from "node:test";

import {
  buildDispatchPlaybook,
  decodeVin,
  fetchCpscRecalls,
  fetchNhtsaRecalls,
  matchAssetsAgainstRecalls
} from "../packages/core/src/index.js";

test("live NHTSA vPIC, NHTSA Recalls, and CPSC SaferProducts APIs return real data end-to-end", async () => {
  const vinDecoded = await decodeVin("1FTFW1E84RFA00001");
  assert.equal(vinDecoded.ok, true);
  assert.equal(vinDecoded.make, "FORD");
  assert.equal(vinDecoded.model, "F-150");
  assert.equal(vinDecoded.modelYear, 2024);

  const nhtsa = await fetchNhtsaRecalls({
    make: vinDecoded.make,
    model: vinDecoded.model,
    modelYear: vinDecoded.modelYear
  });
  assert.equal(nhtsa.dataSource, "live");
  assert.ok(nhtsa.records.length > 0, "Expected live recalls for 2024 Ford F-150");

  const cpsc = await fetchCpscRecalls({ recallDateStart: "2026-01-01", limit: 10 });
  assert.equal(cpsc.dataSource, "live");
  assert.ok(cpsc.records.length > 0, "Expected live CPSC recalls in 2026");

  const asset = {
    id: "live-f150",
    kind: "vehicle",
    name: "Live Test Truck 2024 Ford F-150",
    vin: vinDecoded.vin,
    make: vinDecoded.make,
    model: vinDecoded.model,
    modelYear: vinDecoded.modelYear,
    criticality: "critical",
    location: "Live Test Yard",
    owner: "QA"
  };

  const { matches } = matchAssetsAgainstRecalls([asset], nhtsa.records);
  assert.ok(matches.length > 0);
  const playbook = await buildDispatchPlaybook(matches[0], { issueKey: "LIVE-1" });
  assert.match(playbook.digest, /^[a-f0-9]{64}$/);
  assert.ok(playbook.markdown.includes("NHTSA"));
});
