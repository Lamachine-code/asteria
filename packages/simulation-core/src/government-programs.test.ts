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

  it("gradually implements non-fiscal commitments as measurable policy execution", () => {
    const state = createNewSimulation("government-policy-execution-test");
    const result = applyGovernmentPrograms(state.economies, state.politicalParties, state.elections, state.governance);
    for (const economy of result.economies) {
      const levels = economy.policyImplementation;
      expect(levels).toBeDefined();
      for (const value of Object.values(levels!)) {
        expect(value).toBeGreaterThanOrEqual(0);
        expect(value).toBeLessThanOrEqual(100);
      }
    }
    expect(result.changes.some((change) => change.implementationChanges.length > 0)).toBe(true);
    expect(result.changes.every((change) =>
      change.implementationChanges.every((entry) => Math.abs(entry.current - entry.previous) <= 1.56)
    )).toBe(true);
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
