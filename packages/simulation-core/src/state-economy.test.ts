import { describe, expect, it } from "vitest";
import { populateWorld } from "./inhabited-world.js";
import { generateWorld } from "./world-generator.js";
import { buildSpatialWorld } from "./spatial-world.js";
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

  it("derives distinct productive sector accounts from each state's territory", () => {
    const world = generateWorld({ seed: "economy-test" });
    const spatial = buildSpatialWorld(world, inhabited);
    const economies = initializeStateEconomies(inhabited, spatial);
    expect(economies).toHaveLength(inhabited.states.length);
    for (const economy of economies) {
      expect(economy.sectors).toHaveLength(4);
      expect(economy.sectors!.map((sector) => sector.sector).sort()).toEqual([
        "agriculture", "energy", "forestry", "mining"
      ]);
      for (const sector of economy.sectors!) {
        expect(sector.capacity).toBeGreaterThanOrEqual(0);
        expect(sector.capacity).toBeLessThanOrEqual(100);
        expect(sector.annualOutput).toBeGreaterThanOrEqual(0);
      }
    }
    expect(economies.some((economy) => new Set(economy.sectors!.map((sector) => sector.capacity)).size > 1)).toBe(true);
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

  it("turns infrastructure and balanced regulation into gradual productivity gains", () => {
    const base = initializeStateEconomies(inhabited);
    const infrastructureOnly = base.map((economy) => ({
      ...economy,
      policyImplementation: { socialProtection: 0, defense: 0, economicRegulation: 0, infrastructure: 100 }
    }));
    const balancedRegulationOnly = base.map((economy) => ({
      ...economy,
      policyImplementation: { socialProtection: 0, defense: 0, economicRegulation: 50, infrastructure: 0 }
    }));
    const baselineResult = closeMonthlyBudgets(inhabited, base);
    const infrastructureResult = closeMonthlyBudgets(inhabited, infrastructureOnly);
    const regulationResult = closeMonthlyBudgets(inhabited, balancedRegulationOnly);

    for (let index = 0; index < base.length; index += 1) {
      const baseline = baselineResult.economies[index]!;
      const infrastructure = infrastructureResult.economies[index]!;
      const regulation = regulationResult.economies[index]!;
      expect(infrastructure.gdpPerCapita).toBeGreaterThan(baseline.gdpPerCapita);
      expect(regulation.gdpPerCapita).toBeGreaterThan(baseline.gdpPerCapita);
      expect(infrastructure.gdpPerCapita / base[index]!.gdpPerCapita).toBeLessThan(1.001);
      expect(regulation.gdpPerCapita / base[index]!.gdpPerCapita).toBeLessThan(1.001);
    }
  });


  it("makes infrastructure returns depend on the state's real corridor network", () => {
    const base = initializeStateEconomies(inhabited);
    const invested = base.map((economy) => ({
      ...economy,
      policyImplementation: { socialProtection: 0, defense: 0, economicRegulation: 0, infrastructure: 100 }
    }));
    const world = generateWorld({ seed: "economy-test" });
    const spatial = buildSpatialWorld(world, inhabited);
    const withoutGeography = closeMonthlyBudgets(inhabited, invested);
    const withGeography = closeMonthlyBudgets(inhabited, invested, spatial);

    for (let index = 0; index < invested.length; index += 1) {
      const plain = withoutGeography.economies[index]!;
      const connected = withGeography.economies[index]!;
      expect(connected.gdpPerCapita).toBeGreaterThanOrEqual(plain.gdpPerCapita);
      expect(connected.gdpPerCapita).toBeLessThan(invested[index]!.gdpPerCapita * 1.001);
    }
    expect(withGeography.economies).toHaveLength(inhabited.states.length);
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
