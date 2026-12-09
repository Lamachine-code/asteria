import { describe, expect, it } from "vitest";
import { createNewSimulation } from "./simulation-runtime.js";
import { updatePartyStrategies } from "./party-strategy.js";

describe("adaptive party strategy", () => {
  it("adapts programmes to public voter estimates without changing ideological identity", () => {
    const state = createNewSimulation("party-strategy-adaptation-test");
    const party = state.politicalParties.find((entry) => entry.family === "economic")!;
    const electorate = state.electorates.find((entry) => entry.stateId === party.stateId)!;
    const shiftedElectorate = {
      ...electorate,
      blocs: electorate.blocs.map((bloc) => ({
        ...bloc,
        estimatedPreferences: {
          economicIntervention: 100,
          redistribution: 100,
          socialTraditionalism: 100,
          nationalSovereignty: 100,
          civilLiberties: 100,
          environmentalPriority: 100
        }
      }))
    };

    const update = updatePartyStrategies([party], [shiftedElectorate], 180);
    const revised = update.parties[0]!;
    expect(update.revisions).toHaveLength(1);
    expect(revised.programRevision).toBe(1);
    expect(revised.program).not.toEqual(party.program);
    expect(revised.ideology).toEqual(party.ideology);
    expect(revised.lastStrategyReviewDay).toBe(180);
    expect(revised.lastProgramRevisionDay).toBe(180);
    expect(revised.lastProgramRevisionReason).toBeTruthy();
    for (const value of Object.values(revised.program)) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(100);
    }
  });

  it("does not revise a programme already aligned with its doctrine and electorate", () => {
    const state = createNewSimulation("party-strategy-no-change-test");
    const party = state.politicalParties.find((entry) => entry.family === "civic")!;
    const electorate = state.electorates.find((entry) => entry.stateId === party.stateId)!;
    const alignedElectorate = {
      ...electorate,
      blocs: electorate.blocs.map((bloc) => ({
        ...bloc,
        estimatedPreferences: { ...party.ideology }
      }))
    };
    const update = updatePartyStrategies([party], [alignedElectorate], 180);
    expect(update.revisions).toHaveLength(0);
    expect(update.parties[0]!.program).toEqual(party.program);
    expect(update.parties[0]!.programRevision).toBe(0);
    expect(update.parties[0]!.lastStrategyReviewDay).toBe(180);
  });

  it("does not reassess a party before its strategic review interval", () => {
    const state = createNewSimulation("party-strategy-cooldown-test");
    const party = state.politicalParties[0]!;
    const electorate = state.electorates.find((entry) => entry.stateId === party.stateId)!;
    const reviewed = updatePartyStrategies([party], [electorate], 180).parties[0]!;
    const beforeCooldown = updatePartyStrategies([reviewed], [electorate], 300).parties[0]!;
    expect(beforeCooldown).toEqual(reviewed);
  });

  it("does not expose or use hidden voter preferences", () => {
    const state = createNewSimulation("party-strategy-information-test");
    const party = state.politicalParties[0]!;
    const electorate = state.electorates.find((entry) => entry.stateId === party.stateId)!;
    const publicOnly = {
      ...electorate,
      blocs: electorate.blocs.map(({ underlyingPreferences: _hidden, ...bloc }) => bloc)
    } as typeof electorate;
    expect(() => updatePartyStrategies([party], [publicOnly], 180)).not.toThrow();
  });
});
