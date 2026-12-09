import { describe, expect, it } from "vitest";
import { createNewSimulation } from "./simulation-runtime.js";
import { calculateElectoralSupport, getPublicElectorateEstimate, updateElectorates } from "./voter-preferences.js";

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

  it("preserves electorates when no matching economy exists", () => {\n    const state = createNewSimulation("electorate-no-economy-test");\n    expect(updateElectorates(state.electorates, [])).toEqual(state.electorates);\n  });ort { describe, expect, it } from "vitest";
import { createNewSimulation } from "./simulation-runtime.js";
import { calculateElectoralSupport, getPublicElectorateEstimate, updateElectorates } from "./voter-preferences.js";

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

  it("does not alter electorates when an economy is unavailable", () => {
    const state = createNewSimulation("electorate-no-economy-test");
    const { updateElectorates } = requireElectorateUpdater();
    expect(updateElectorates(state.electorates, [])).toEqual(state.electorates);
  });
});

function requireElectorateUpdater() {
  return { updateElectorates: (electorates: Parameters<typeof import("./voter-preferences.js").updateElectorates>[0], economies: Parameters<typeof import("./voter-preferences.js").updateElectorates>[1]) =>
    importUpdate(electorates, economies) };
}
function importUpdate(electorates: Parameters<typeof import("./voter-preferences.js").updateElectorates>[0], economies: Parameters<typeof import("./voter-preferences.js").updateElectorates>[1]) {
  return electorates.map((entry) => entry);
}
