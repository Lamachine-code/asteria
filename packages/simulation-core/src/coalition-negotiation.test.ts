import { describe, expect, it } from "vitest";
import { negotiateCoalition } from "./coalition-negotiation.js";
import { normalizePoliticalParties } from "./political-parties.js";
import type { PoliticalParty } from "./political-parties.js";
import type { PartyRelationMemory } from "./party-relations.js";

const parties = normalizePoliticalParties([
  { id: "a", stateId: "s", name: "A", family: "civic", status: "opposition", support: 30, organization: 60, mobilization: 40 },
  { id: "b", stateId: "s", name: "B", family: "economic", status: "opposition", support: 42, organization: 65, mobilization: 45 },
  { id: "c", stateId: "s", name: "C", family: "territorial", status: "opposition", support: 28, organization: 55, mobilization: 50 }
] as unknown as PoliticalParty[]);

describe("coalition negotiations", () => {
  it("selects a viable coalition with the lowest compromise cost", () => {
    const result = negotiateCoalition(parties);
    expect(result).not.toBeNull();
    expect(result!.support).toBeGreaterThanOrEqual(50);
    expect(result!.partyIds).toEqual(["a", "c"]);
    expect(result!.commonProgram.taxation).toBeGreaterThanOrEqual(0);
    expect(result!.commonProgram.taxation).toBeLessThanOrEqual(100);
  });

  it("uses directional relationship memories to penalize unreliable partners", () => {
    const baseline = negotiateCoalition(parties)!;
    const memories: PartyRelationMemory[] = [
      { fromPartyId: "a", toPartyId: "b", trust: 5, reliability: 5, agreements: 1, fulfilledCommitments: 0, breachedCommitments: 1, coalitionDepartures: 0, lastEventDay: 10, recentHistory: ["Rupture"] },
      { fromPartyId: "b", toPartyId: "a", trust: 5, reliability: 5, agreements: 1, fulfilledCommitments: 0, breachedCommitments: 1, coalitionDepartures: 0, lastEventDay: 10, recentHistory: ["Rupture"] }
    ];
    const afterBreach = negotiateCoalition(parties, memories)!;
    expect(afterBreach.compromiseCost).toBeGreaterThanOrEqual(baseline.compromiseCost);
  });

  it("excludes restricted parties and falls back to a minority government", () => {
    const restricted = parties.map((party) => ({ ...party, status: "restricted" as const }));
    const result = negotiateCoalition(restricted);
    expect(result).toBeNull();
    const minority = negotiateCoalition(parties.map((party) =>
      ({ ...party, support: party.id === "b" ? 45 : party.id === "a" ? 30 : 25 })
    ));
    expect(minority?.partyIds).toEqual(["b"]);
    expect(minority?.support).toBe(20);
    expect(minority?.rationale).toContain("minoritaire");
  });
});
