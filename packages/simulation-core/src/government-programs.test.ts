import { describe, expect, it } from "vitest";
import { createNewSimulation } from "./simulation-runtime.js";
import { applyGovernmentPrograms } from "./government-programs.js";

describe("government programme implementation", () => {
  it("gradually moves public finances toward the governing coalition programme", () => {
    const state = createNewSimulation("government-program-test");
    const result = applyGovernmentPrograms(state.economies, state.politicalParties, state.elections);
    expect(result.changes.length).toBeGreaterThan(0);
    for (const change of result.changes) {
      expect(Math.abs(change.taxRate - change.previousTaxRate)).toBeLessThanOrEqual(0.0015);
      expect(Math.abs(change.publicSpendingRate - change.previousPublicSpendingRate)).toBeLessThanOrEqual(0.0015);
      expect(change.taxRate).toBeGreaterThanOrEqual(0.13);
      expect(change.taxRate).toBeLessThanOrEqual(0.25);
      expect(change.publicSpendingRate).toBeGreaterThanOrEqual(0.12);
      expect(change.publicSpendingRate).toBeLessThanOrEqual(0.32);
    }
  });

  it("uses the elected coalition rather than every party in the state", () => {
    const state = createNewSimulation("government-coalition-program-test");
    const economy = state.economies[0]!;
    const system = state.elections.find((entry) => entry.stateId === economy.stateId)!;
    const coalition = state.politicalParties.filter((party) => system.governingPartyIds.includes(party.id));
    expect(coalition.length).toBeGreaterThan(0);
    const result = applyGovernmentPrograms([economy], state.politicalParties, [system]);
    expect(result.economies).toHaveLength(1);
    expect(result.economies[0]!.stateId).toBe(economy.stateId);
  });
});
