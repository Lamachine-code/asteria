import { describe, expect, it } from "vitest";
import { populateWorld } from "./inhabited-world.js";
import { generateWorld } from "./world-generator.js";
import { applyAnnualPopulationGrowth, closeMonthlyBudgets, initializeStateEconomies } from "./state-economy.js";

describe("state economy and population", () => {
  const inhabited = populateWorld(generateWorld({ seed: "economy-test" }));
  it("creates reproducible, finite state budgets", () => {
    const a = initializeStateEconomies(inhabited);
    const b = initializeStateEconomies(inhabited);
    expect(a).toEqual(b);
    expect(a).toHaveLength(inhabited.states.length);
    for (const state of a) {
      expect(state.annualGDP).toBeGreaterThan(0);
      expect(state.treasury).toBeGreaterThanOrEqual(0);
      expect(state.taxRate).toBeGreaterThan(0);
      expect(state.publicSpendingRate).toBeGreaterThan(0);
    }
  });

  it("grows populations annually without losing people to rounding", () => {
    const economies = initializeStateEconomies(inhabited);
    const result = applyAnnualPopulationGrowth(inhabited, economies);
    expect(result.inhabited.totalPopulation).toBeGreaterThan(inhabited.totalPopulation);
    expect(result.inhabited.totalPopulation).toBe(result.inhabited.states.reduce((sum, state) => sum + state.population, 0));
    for (const state of result.inhabited.states) {
      const settlementTotal = result.inhabited.settlements.filter((entry) => entry.stateId === state.id).reduce((sum, entry) => sum + entry.population, 0);
      expect(settlementTotal).toBe(state.population);
    }
  });

  it("closes monthly budgets and records deficits or surpluses", () => {
    const economies = initializeStateEconomies(inhabited);
    const result = closeMonthlyBudgets(inhabited, economies);
    expect(result.economies).toHaveLength(inhabited.states.length);
    for (const state of result.economies) {
      expect(state.annualGDP).toBe(state.gdpPerCapita * inhabited.states.find((entry) => entry.id === state.stateId)!.population);
      expect(state.treasury).toBeGreaterThanOrEqual(0);
      expect(state.debt).toBeGreaterThanOrEqual(0);
    }
  });
});
