import { describe, expect, it } from "vitest";
import { createNewSimulation } from "./simulation-runtime.js";
import {
  calculateElectoralSupport, getPublicElectorateEstimate, updateElectorates
} from "./voter-preferences.js";

describe("voter preferences", () => {
  it("generates deterministic, heterogeneous electorates with imperfect public estimates", () => {
    const first = createNewSimulation("electorate-test");
    const second = createNewSimulation("electorate-test");
    expect(first.electorates).toEqual(second.electorates);
    expect(first.electorates).toHaveLength(first.inhabited.states.length);
    for (const electorate of first.electorates) {
      expect(electorate.blocs).toHaveLength(4);
      expect(electorate.blocs.reduce((sum, bloc) => sum + bloc.populationShare, 0)).toBeCloseTo(100, 1);
      expect(electorate.blocs.every((bloc) => bloc.underlyingPreferences && bloc.estimatedPreferences)).toBe(true);
      expect(electorate.blocs.some((bloc) =>
        bloc.underlyingPreferences.redistribution !== bloc.estimatedPreferences.redistribution
      )).toBe(true);
      expect(getPublicElectorateEstimate(electorate).every((bloc) => !("underlyingPreferences" in bloc))).toBe(true);
    }
  });

  it("calculates election support from voter preferences, programmes and turnout", () => {
    const state = createNewSimulation("electoral-support-test");
    const electorate = state.electorates[0]!;
    const parties = state.politicalParties.filter((party) => party.stateId === electorate.stateId);
    const support = calculateElectoralSupport(parties, [electorate]);
    expect(support).toHaveLength(parties.length);
    expect(support.reduce((sum, party) => sum + party.support, 0)).toBeCloseTo(100, 1);
    expect(support.map((party) => party.support)).not.toEqual(parties.map((party) => party.support));
  });

  it("lets public voter estimates follow economic shifts gradually", () => {
    const state = createNewSimulation("electorate-estimate-drift-test");
    const pressuredEconomies = state.economies.map((economy) => ({
      ...economy,
      lastMonthlyBalance: -economy.lastMonthlyRevenue * 0.5
    }));
    const updated = updateElectorates(state.electorates, pressuredEconomies);
    const before = state.electorates[0]!;
    const after = updated[0]!;
    expect(after.blocs[0]!.underlyingPreferences.redistribution).not.toBe(before.blocs[0]!.underlyingPreferences.redistribution);
    expect(after.blocs[0]!.estimatedPreferences.redistribution).not.toBe(before.blocs[0]!.estimatedPreferences.redistribution);
    expect(Math.abs(after.blocs[0]!.estimatedPreferences.redistribution - before.blocs[0]!.estimatedPreferences.redistribution))
      .toBeLessThan(Math.abs(after.blocs[0]!.underlyingPreferences.redistribution - before.blocs[0]!.underlyingPreferences.redistribution));
  });

  it("preserves electorates when no matching economy exists", () => {
    const state = createNewSimulation("electorate-no-economy-test");
    expect(updateElectorates(state.electorates, [])).toEqual(state.electorates);
  });
});
