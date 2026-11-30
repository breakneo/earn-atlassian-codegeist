import React, { useEffect, useState } from "react";
import ForgeReconciler, {
  Button,
  Heading,
  Inline,
  Lozenge,
  SectionMessage,
  Stack,
  Text
} from "@forge/react";
import { invoke } from "@forge/bridge";

const IssuePanelApp = () => {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadContext = async () => {
    setLoading(true);
    try {
      const res = await invoke("getIssueRecallContext");
      setData(res);
    } catch (err) {
      setData({ ok: false, error: String(err) });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadContext();
  }, []);

  if (loading) {
    return <Text>Scanning Jira ticket context against live NHTSA & CPSC feeds...</Text>;
  }

  if (!data?.ok) {
    return (
      <SectionMessage appearance="error" title="Recall Context Unavailable">
        <Text>{data?.error || "Unable to analyze current issue."}</Text>
      </SectionMessage>
    );
  }

  const top = data.topMatch;
  const playbook = data.playbook;

  return (
    <Stack space="space.150">
      <Inline space="space.100" alignBlock="center">
        <Heading as="h3">RecallDispatch Live Assessment ({data.issueKey})</Heading>
        {top ? (
          <Lozenge appearance={top.risk.lozengeAppearance}>
            {top.risk.tier} {top.risk.score}/100
          </Lozenge>
        ) : (
          <Lozenge appearance="success">CLEAR</Lozenge>
        )}
        <Button appearance="subtle" onClick={loadContext}>
          Re-check
        </Button>
      </Inline>

      <SectionMessage appearance="discovery" title="Assignable Remote Agent Ready (A2A 1.0)">
        <Text>
          Assign this work item to RecallDispatch Agent or @RecallDispatch Agent in comments to stream step-by-step VIN verification, hazard checks, and warranty claim drafting.
        </Text>
      </SectionMessage>

      {top && playbook ? (
        <Stack space="space.100">
          <Inline space="space.075">
            <Lozenge appearance="inprogress">
              {top.recall.source} #{top.recall.campaignNumber}
            </Lozenge>
            <Lozenge appearance="default">{top.risk.slaLabel}</Lozenge>
            {top.recall.parkIt && <Lozenge appearance="removed">DO NOT DRIVE</Lozenge>}
            {top.recall.parkOutSide && <Lozenge appearance="moved">PARK OUTSIDE</Lozenge>}
            {top.recall.overTheAirUpdate && <Lozenge appearance="success">OTA ELIGIBLE</Lozenge>}
          </Inline>
          <Text>Asset: {top.asset.name}</Text>
          <Text>Component: {top.recall.component}</Text>
          <Text>Immediate Action: {playbook.immediateDirectives.join(" | ")}</Text>
          <Text>Official Remedy: {top.recall.remedy}</Text>
          <Text>Evidence SHA-256: {playbook.digest}</Text>
        </Stack>
      ) : (
        <Text>
          No active NHTSA or CPSC recall matched identifiers on this ticket. Add a 17-character VIN or vehicle model/year (e.g. "2024 Ford F-150") in the summary or description.
        </Text>
      )}
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <IssuePanelApp />
  </React.StrictMode>
);
