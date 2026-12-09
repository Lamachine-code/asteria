import { describe, expect, it } from "vitest";
import { populateWorld } from "./inhabited-world.js";
import { generateWorld } from "./world-generator.js";
import { initializeStateEconomies } from "./state-economy.js";
import { initializePoliticalGroups, updatePoliticalGroups } from "./political-groups.js";

describe("political interest groups", () => {
  const inhabited = populateWorld(generateWorld({ seed: "political-groups-test" }));
  const economies = initializeStateEconomies(inhabited);

  it("creates three deterministic, bounded interest groups per state", () => {
    const first = initializePoliticalGroups(inhabited);
    expect(first).toEqual(initializePoliticalGroups(inhabited));
    expect(first).toHaveLength(inhabited.states.length * 3);
    for (const state of inhabited.states) {
      const groups = first.filter((group) => group.stateId === state.id);
      expect(groups).toHaveLength(3);
      expect(groups.reduce((sum, group) => sum + group.influence, 0)).toBeCloseTo(100, 1);
      expect(groups.every((group) => group.satisfaction >= 0 && group.satisfaction <= 100 &&
        group.mobilization >= 0 && group.mobilization <= 100)).toBe(true);
    }
  });

  it("updates group satisfaction and derives weighted political signals", () => {
    const initial = initializePoliticalGroups(inhabited);
    const result = updatePoliticalGroups(initial, economies.map((economy) => ({
      ...economy,
      publicSpendingRate: 0.28,
      lastMonthlyRevenue: 100,
      lastMonthlyExpenditure: 80,
      lastMonthlyBalance: 20
    })));
    expect(result.groups).toHaveLength(initial.length);
    expect(result.stateSignals).toHaveLength(inhabited.states.length);
    expect(result.groups.some((group) => group.lastMonthlySatisfactionChange !== 0)).toBe(true);
    expect(result.stateSignals.every((signal) => signal.weightedSatisfaction >= 0 &&
      signal.weightedSatisfaction <= 100 && signal.weightedMobilization >= 0 &&
      signal.weightedMobilization <= 100)).toBe(true);
  });

  it("lets social protection and infrastructure execution improve their constituencies gradually", () => {
    const initial = initializePoliticalGroups(inhabited);
    const baseline = updatePoliticalGroups(initial, economies);
    const implemented = updatePoliticalGroups(initial, economies.map((economy) => ({
      ...economy,
      policyImplementation: {
        socialProtection: 100,
        defense: 0,
        economicRegulation: 0,
        infrastructure: 100
      }
    })));
    let improvedConstituencies = 0;
    for (const group of initial) {
      const baselineGroup = baseline.groups.find((entry) => entry.id === group.id)!;
      const implementedGroup = implemented.groups.find((entry) => entry.id === group.id)!;
      if (group.type === "public_service_constituencies" || group.type === "territorial_interests") {
        // The monthly satisfaction change is capped, so a group already at
        // the positive cap may tie even though its policy target improved.
        expect(implementedGroup.satisfaction).toBeGreaterThanOrEqual(baselineGroup.satisfaction);
        if (implementedGroup.satisfaction > baselineGroup.satisfaction) improvedConstituencies += 1;
      } else {
        expect(implementedGroup.satisfaction).toBe(baselineGroup.satisfaction);
      }
    }
    expect(improvedConstituencies).toBeGreaterThan(0);
  });

  it("keeps group indicators bounded under severe fiscal stress", () => {
    const result = updatePoliticalGroups(initializePoliticalGroups(inhabited), economies.map((economy) => ({
      ...economy,
      publicSpendingRate: 0.35,
      lastMonthlyRevenue: 1,
      lastMonthlyExpenditure: 100,
      lastMonthlyBalance: -99
    })));
    expect(result.groups.every((group) => group.satisfaction >= 0 && group.satisfaction <= 100 &&
      group.mobilization >= 0 && group.mobilization <= 100)).toBe(true);
  });
});
