import { describe, expect, it } from "vitest";
import { initializeElectionSystems, nextElectionDay, refreshElectionSystems, resolveDueElections } from "./elections.js";
import { normalizePoliticalParties } from "./political-parties.js";
import type { PoliticalParty } from "./political-parties.js";

const parties = normalizePoliticalParties([
  { id: "state-a", stateId: "state", name: "Parti A", family: "civic", status: "governing", support: 30, organization: 60, mobilization: 40 },
  { id: "state-b", stateId: "state", name: "Parti B", family: "economic", status: "opposition", support: 42, organization: 65, mobilization: 45 },
  { id: "state-c", stateId: "state", name: "Parti C", family: "territorial", status: "opposition", support: 28, organization: 55, mobilization: 50 }
] as unknown as PoliticalParty[]);

describe("election systems", () => {
  it("uses a four-year calendar with leap years accounted for", () => {
    expect(nextElectionDay(0)).toBe(1461);
    expect(nextElectionDay(1461)).toBe(2922);
  });

  it("forms a governing coalition from parties able to command a majority", () => {
    const systems = initializeElectionSystems([{ stateId: "state", regime: "parliamentary_republic" }], parties);
    const result = resolveDueElections(systems, parties, 1461);
    expect(result.results).toHaveLength(1);
    expect(result.results[0]?.winningPartyIds).toEqual(["state-a", "state-c"]);
    expect(result.results[0]?.governmentSupport).toBe(58);
    expect(result.parties.filter((party) => party.status === "governing").map((party) => party.id)).toEqual(["state-a", "state-c"]);
    expect(result.systems[0]?.lastElectionDay).toBe(1461);
    expect(result.systems[0]?.nextElectionDay).toBe(2922);
    expect(result.systems[0]?.coalitionStability).toBeGreaterThan(0);
  });

  it("does not schedule pluralist elections in non-electoral regimes", () => {
    const restricted = parties.map((party, index) => ({ ...party, status: index === 0 ? "governing" as const : "restricted" as const }));
    const systems = initializeElectionSystems([{ stateId: "state", regime: "military_junta" }], restricted);
    expect(systems[0]?.electionEligible).toBe(false);
    expect(systems[0]?.nextElectionDay).toBeNull();
    expect(resolveDueElections(systems, restricted, 5000).results).toHaveLength(0);
  });


  it("refreshes coalition support after monthly party shifts", () => {
    const systems = initializeElectionSystems([{ stateId: "state", regime: "parliamentary_republic" }], parties);
    const changed = parties.map((party) => party.id === "state-a" ? { ...party, support: 35 } : party.id === "state-b" ? { ...party, support: 37 } : { ...party, support: 28 });
    const refreshed = refreshElectionSystems(systems, changed);
    expect(refreshed[0]?.governmentSupport).toBe(35);
    expect(refreshed[0]?.coalitionStability).not.toBe(systems[0]?.coalitionStability);
  });

  it("does not resolve an election before its due day", () => {
    const systems = initializeElectionSystems([{ stateId: "state", regime: "presidential_republic" }], parties);
    expect(resolveDueElections(systems, parties, 1460).results).toHaveLength(0);
  });
});
