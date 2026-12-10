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

  it("reports each partner's bargaining influence and programme concessions", () => {
    const result = negotiateCoalition(parties)!;
    expect(result.concessions.map((entry) => entry.partyId).sort()).toEqual([...result.partyIds].sort());
    expect(result.concessions.reduce((sum, entry) => sum + entry.influence, 0)).toBeCloseTo(100, 0);
    expect(result.concessions.every((entry) =>
      entry.influence >= 0 && entry.influence <= 100
      && entry.programDistance >= 0 && entry.programDistance <= 100
      && entry.ideologicalDistance >= 0 && entry.ideologicalDistance <= 100
    )).toBe(true);
  });

  it("records issue-by-issue offers and acceptance from every coalition partner", () => {
    const result = negotiateCoalition(parties)!;
    expect(result.rounds).toHaveLength(result.partyIds.length * 6);
    expect(result.rounds.every((entry) =>
      entry.round > 0
      && entry.proposedValue >= 0 && entry.proposedValue <= 100
      && entry.partyPosition >= 0 && entry.partyPosition <= 100
      && (entry.response === "accepted" || entry.response === "rejected")
    )).toBe(true);
    expect(result.rounds.every((entry) => entry.response === "accepted")).toBe(true);
  });

  it("rejects a shared programme when a partner's policy red line is exceeded", () => {
    const divided = parties.slice(0, 2).map((party) => ({
      ...party,
      support: 50,
      strategicFlexibility: 0,
      program: party.id === "a"
        ? { ...party.program, taxation: 0 }
        : { ...party.program, taxation: 60 }
    }));
    const result = negotiateCoalition(divided);
    expect(result).not.toBeNull();
    expect(result!.partyIds).not.toContain("a") || expect(result!.partyIds).not.toContain("b");
    expect(result!.rounds.every((entry) => entry.response === "accepted")).toBe(true);
  });

  it("uses directional relationship memories to penalize unreliable partners", () => {
    const baseline = negotiateCoalition(parties)!;
    const memories: PartyRelationMemory[] = [
      { fromPartyId: "a", toPartyId: "c", trust: 5, reliability: 5, agreements: 1, fulfilledCommitments: 0, breachedCommitments: 1, coalitionDepartures: 0, lastEventDay: 10, recentHistory: ["Rupture"] },
      { fromPartyId: "c", toPartyId: "a", trust: 5, reliability: 5, agreements: 1, fulfilledCommitments: 0, breachedCommitments: 1, coalitionDepartures: 0, lastEventDay: 10, recentHistory: ["Rupture"] }
    ];
    const afterBreach = negotiateCoalition(parties, memories)!;
    expect(afterBreach.compromiseCost).toBeGreaterThanOrEqual(baseline.compromiseCost);
  });

  it("does not force a coalition across an ideological red line", () => {
    const divided = parties.map((party) => ({
      ...party,
      status: party.id === "c" ? "restricted" as const : party.status,
      support: party.id === "c" ? 20 : 40,
      ideology: party.id === "a"
        ? { ...party.ideology, economicIntervention: 0 }
        : party.id === "b"
          ? { ...party.ideology, economicIntervention: 100 }
          : party.ideology
    }));
    const result = negotiateCoalition(divided);
    expect(result?.partyIds).toEqual(["a"]);
    expect(result?.rationale).toContain("minoritaire");
  });

  it("excludes restricted parties and falls back to a minority government", () => {
    const restricted = parties.map((party) => ({ ...party, status: "restricted" as const }));
    const result = negotiateCoalition(restricted);
    expect(result).toBeNull();
    const minority = negotiateCoalition(parties.map((party) =>
      ({ ...party, support: party.id === "b" ? 15 : party.id === "a" ? 20 : 10 })
    ));
    expect(minority?.partyIds).toEqual(["a"]);
    expect(minority?.support).toBe(20);
    expect(minority?.rationale).toContain("minoritaire");
  });
});
