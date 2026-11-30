import React, { useEffect, useState } from "react";
import ForgeReconciler, {
  Box,
  Button,
  DynamicTable,
  Heading,
  Inline,
  Lozenge,
  SectionMessage,
  Stack,
  Text,
  Textfield
} from "@forge/react";
import { invoke } from "@forge/bridge";

const App = () => {
  const [state, setState] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState("");
  const [vinInput, setVinInput] = useState("");
  const [banner, setBanner] = useState(null);

  const refreshState = async () => {
    setLoading(true);
    try {
      const res = await invoke("getDashboardState");
      setState(res);
    } catch (err) {
      setBanner({ appearance: "error", title: "Failed to load RecallDispatch state", body: String(err) });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refreshState();
  }, []);

  const handleSeedDemo = async () => {
    setBusyAction("seed");
    setBanner(null);
    try {
      const res = await invoke("seedDemoFleet");
      setState(res);
      setBanner({
        appearance: "success",
        title: "Demo Fleet Loaded & Synced with Live Government Feeds",
        body: `Loaded ${res.assets.length} assets and detected ${res.summary.totalMatches} recall match(es) (${res.summary.doNotDriveCount} Do-Not-Drive).`
      });
    } catch (err) {
      setBanner({ appearance: "error", title: "Seed failed", body: String(err) });
    } finally {
      setBusyAction("");
    }
  };

  const handleSyncLive = async () => {
    setBusyAction("sync");
    setBanner(null);
    try {
      const res = await invoke("syncLiveRecalls");
      setState(res);
      setBanner({
        appearance: "information",
        title: "Live NHTSA & CPSC Sync Completed",
        body: `Data source mode: ${res.dataSourceSummary?.mode || "live"}. Active matches: ${res.summary.totalMatches}.`
      });
    } catch (err) {
      setBanner({ appearance: "error", title: "Sync failed", body: String(err) });
    } finally {
      setBusyAction("");
    }
  };

  const handleAddVin = async () => {
    if (!vinInput.trim()) return;
    setBusyAction("vin");
    setBanner(null);
    try {
      const res = await invoke("addAssetByVin", { vin: vinInput.trim() });
      if (!res.ok) {
        setBanner({ appearance: "warning", title: "VIN Lookup Notice", body: res.error });
      } else {
        setState(res.state);
        setVinInput("");
        setBanner({
          appearance: "success",
          title: `Decoded & Added ${res.decoded.modelYear} ${res.decoded.make} ${res.decoded.model}`,
          body: `VIN ${res.decoded.vin} decoded via NHTSA vPIC and scanned for active recalls.`
        });
      }
    } catch (err) {
      setBanner({ appearance: "error", title: "VIN decode error", body: String(err) });
    } finally {
      setBusyAction("");
    }
  };

  const handleCreateTicket = async (match) => {
    setBusyAction(match.matchId);
    setBanner(null);
    try {
      const res = await invoke("createDispatchIssue", { match });
      if (!res.ok) {
        setBanner({ appearance: "error", title: "Ticket Creation Failed", body: res.error });
      } else {
        setBanner({
          appearance: "success",
          title: `Created Recall Dispatch Issue ${res.issueKey}`,
          body: `Open ${res.issueKey} and assign it to @RecallDispatch Agent (or mention it in comments) to stream an A2A field investigation. Evidence SHA-256: ${res.digest.slice(0, 16)}...`
        });
      }
    } catch (err) {
      setBanner({ appearance: "error", title: "Ticket error", body: String(err) });
    } finally {
      setBusyAction("");
    }
  };

  const summary = state?.summary || {
    totalAssets: 0,
    affectedAssets: 0,
    totalMatches: 0,
    criticalCount: 0,
    doNotDriveCount: 0,
    parkOutsideCount: 0
  };
  const matches = state?.matches || [];

  const head = {
    cells: [
      { key: "risk", content: "Risk & SLA" },
      { key: "asset", content: "Monitored Asset" },
      { key: "recall", content: "Regulatory Campaign" },
      { key: "flags", content: "Mandatory Safety Flags" },
      { key: "action", content: "Jira Dispatch" }
    ]
  };

  const rows = matches.map((m) => ({
    key: m.matchId,
    cells: [
      {
        key: "risk",
        content: (
          <Stack space="space.050">
            <Lozenge appearance={m.risk.lozengeAppearance}>
              {m.risk.tier} ({m.risk.score}/100)
            </Lozenge>
            <Text>{m.risk.slaLabel}</Text>
          </Stack>
        )
      },
      {
        key: "asset",
        content: (
          <Stack space="space.050">
            <Text>{m.asset.name}</Text>
            <Text>{m.asset.vin ? `VIN: ${m.asset.vin}` : m.asset.location}</Text>
          </Stack>
        )
      },
      {
        key: "recall",
        content: (
          <Stack space="space.050">
            <Text>
              {m.recall.source} #{m.recall.campaignNumber} — {m.recall.component}
            </Text>
            <Text>{m.recall.summary.slice(0, 130)}...</Text>
          </Stack>
        )
      },
      {
        key: "flags",
        content: (
          <Inline space="space.050">
            {m.recall.parkIt && <Lozenge appearance="removed">DO NOT DRIVE</Lozenge>}
            {m.recall.parkOutSide && <Lozenge appearance="moved">PARK OUTSIDE</Lozenge>}
            {m.recall.overTheAirUpdate && <Lozenge appearance="success">OTA ELIGIBLE</Lozenge>}
            {!m.recall.parkIt && !m.recall.parkOutSide && !m.recall.overTheAirUpdate && (
              <Lozenge appearance="default">PHYSICAL REMEDY</Lozenge>
            )}
          </Inline>
        )
      },
      {
        key: "action",
        content: (
          <Button
            appearance="primary"
            isDisabled={Boolean(busyAction)}
            onClick={() => handleCreateTicket(m)}
          >
            {busyAction === m.matchId ? "Creating..." : "Create Jira Ticket"}
          </Button>
        )
      }
    ]
  }));

  return (
    <Box padding="space.200">
      <Stack space="space.200">
        <Heading as="h2">RecallDispatch — Fleet & Equipment Safety Command Center</Heading>
        <Text>
          Live NHTSA vPIC VIN decoding, NHTSA vehicle recalls, and CPSC equipment safety bulletins connected directly to Jira & RecallDispatch Assignable Agent (A2A 1.0).
        </Text>

        {banner && (
          <SectionMessage appearance={banner.appearance} title={banner.title}>
            <Text>{banner.body}</Text>
          </SectionMessage>
        )}

        <Inline space="space.150" alignBlock="center">
          <Button appearance="primary" isDisabled={Boolean(busyAction)} onClick={handleSeedDemo}>
            {busyAction === "seed" ? "Loading Demo Fleet..." : "Load Demo Fleet & Sync Live Recalls"}
          </Button>
          <Button appearance="default" isDisabled={Boolean(busyAction) || summary.totalAssets === 0} onClick={handleSyncLive}>
            {busyAction === "sync" ? "Syncing..." : "Refresh Live NHTSA / CPSC Feeds"}
          </Button>
          <Lozenge appearance="inprogress">{summary.totalAssets} Assets</Lozenge>
          <Lozenge appearance="removed">{summary.totalMatches} Active Recalls</Lozenge>
          <Lozenge appearance="moved">{summary.doNotDriveCount} Do-Not-Drive</Lozenge>
        </Inline>

        <Inline space="space.100" alignBlock="end">
          <Textfield
            name="vin"
            label="Add Vehicle by 17-Character VIN (NHTSA vPIC Live Decode)"
            placeholder="e.g. 1FTFW1E84RFA00001"
            value={vinInput}
            onChange={(e) => setVinInput(typeof e === "string" ? e : e?.target?.value ?? "")}
          />
          <Button appearance="subtle" isDisabled={Boolean(busyAction) || !vinInput.trim()} onClick={handleAddVin}>
            {busyAction === "vin" ? "Decoding VIN..." : "Decode & Scan VIN"}
          </Button>
        </Inline>

        {loading ? (
          <Text>Loading fleet ledger and recall status...</Text>
        ) : rows.length === 0 ? (
          <SectionMessage appearance="information" title="Ready for First Recall Scan">
            <Text>
              Click "Load Demo Fleet & Sync Live Recalls" above to inject 5 realistic fleet & industrial assets and query live government recall feeds in under 5 seconds.
            </Text>
          </SectionMessage>
        ) : (
          <DynamicTable caption="Prioritized Safety Recalls (Deterministic 0-100 Score)" head={head} rows={rows} />
        )}
      </Stack>
    </Box>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
