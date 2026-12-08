import { describe, expect, it } from "vitest";
import { populateWorld } from "./inhabited-world.js";
import { generateWorld } from "./world-generator.js";
import { initializeStateEconomies } from "./state-economy.js";
import { initializePoliticalClimates, updatePoliticalClimates } from "./political-climate.js";

describe("political climate", () => {
  const inhabited = populateWorld(generateWorld({ seed: "political-climate-test" }));
  const economies = initializeStateEconomies(inhabited);

  it("initializes deterministic, bounded public opinion for every state", () => {
    const first = initializePoliticalClimates(inhabited);
    const second = initializePoliticalClimates(inhabited);
    expect(first).toEqual(second);
    expect(first).toHaveLength(inhabited.states.length);
    expect(first.every((entry) =>
      entry.governmentApproval >= 0 && entry.governmentApproval <= 100 &&
      entry.governmentLegitimacy >= 0 && entry.governmentLegitimacy <= 100 &&
      entry.oppositionPressure >= 0 && entry.oppositionPressure <= 100
    )).toBe(true);
  });

  it("updates approval and opposition pressure from monthly fiscal outcomes", () => {
    const initial = initializePoliticalClimates(inhabited);
    const stateId = inhabited.states[0]!.id;
    const climate = initial.find((entry) => entry.stateId === stateId)!;
    const economy = economies.find((entry) => entry.stateId === stateId)!;
    const result = updatePoliticalClimates(initial, [
      { ...economy, publicSpendingRate: 0.32, lastMonthlyRevenue: 100, lastMonthlyExpenditure: 90, lastMonthlyBalance: 10 }
    ]);
    const updated = result.climates.find((entry) => entry.stateId === stateId)!;
    expect(updated.governmentApproval).toBeGreaterThan(climate.governmentApproval);
    expect(updated.oppositionPressure).toBeLessThan(climate.oppositionPressure);
    expect(updated.lastMonthlyApprovalChange).toBeGreaterThan(0);
    expect(result.climates.filter((entry) => entry.stateId !== stateId)).toEqual(
      initial.filter((entry) => entry.stateId !== stateId)
    );
  });

  it("incorporates organized group satisfaction and mobilization into government approval", () => {
    const initial = initializePoliticalClimates(inhabited);
    const stateId = inhabited.states[0]!.id;
    const economy = economies.find((entry) => entry.stateId === stateId)!;
    const withoutGroups = updatePoliticalClimates(initial, [economy]);
    const withGroups = updatePoliticalClimates(initial, [economy], [{
      stateId, weightedSatisfaction: 90, weightedMobilization: 10
    }]);
    expect(withGroups.climates.find((entry) => entry.stateId === stateId)!.governmentApproval)
      .toBeGreaterThan(withoutGroups.climates.find((entry) => entry.stateId === stateId)!.governmentApproval);
  });

  it("keeps all political indicators within their bounds", () => {
    const initial = initializePoliticalClimates(inhabited).map((entry) => ({
      ...entry, governmentApproval: 99, governmentLegitimacy: 99, oppositionPressure: 1
    }));
    const result = updatePoliticalClimates(initial, economies.map((entry) => ({
      ...entry, publicSpendingRate: 0.35, lastMonthlyRevenue: 1, lastMonthlyExpenditure: 10, lastMonthlyBalance: -9
    })));
    expect(result.climates.every((entry) =>
      entry.governmentApproval >= 0 && entry.governmentApproval <= 100 &&
      entry.governmentLegitimacy >= 0 && entry.governmentLegitimacy <= 100 &&
      entry.oppositionPressure >= 0 && entry.oppositionPressure <= 100
    )).toBe(true);
  });
});
