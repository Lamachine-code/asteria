import { describe, expect, it } from "vitest";
import { populateWorld } from "./inhabited-world.js";
import { generateWorld } from "./world-generator.js";
import { initializeStateEconomies } from "./state-economy.js";
import { generateStateGovernance } from "./state-governance.js";
import {
  enactPlayerPolicy, estimatePolicyEffectiveness, initializePlayer, recoverMonthlyPoliticalCapital
} from "./player-agency.js";

describe("player political agency", () => {
  const inhabited = populateWorld(generateWorld({ seed: "player-agency-test" }));
  const economies = initializeStateEconomies(inhabited);
  const player = initializePlayer(inhabited);
  const governance = generateStateGovernance(inhabited).find((entry) => entry.stateId === player.stateId)!;

  it("creates a party leader with limited political capital in a real state", () => {
    expect(player.office).toBe("party_leader");
    expect(player.partyId).toBe(inhabited.states[0]!.id + "-party-civic");
    expect(player.executiveRole).toBe("head_of_government");
    expect(inhabited.states.some((state) => state.id === player.stateId)).toBe(true);
    expect(player.politicalCapital).toBe(60);
  });

  it("enacts a bounded spending adjustment only in the player's state", () => {
    const result = enactPlayerPolicy(player, economies, governance, "increase_public_spending");
    const updated = result.economies.find((entry) => entry.stateId === player.stateId)!;
    expect(updated.publicSpendingRate).toBeCloseTo(
      economies.find((entry) => entry.stateId === player.stateId)!.publicSpendingRate + 0.01 * estimatePolicyEffectiveness(governance)
    );
    expect(result.player.politicalCapital).toBe(40);
    expect(result.implementationRate).toBeGreaterThan(0);
    expect(result.implementationRate).toBeLessThanOrEqual(0.95);
    expect(result.economies.filter((entry) => entry.stateId !== player.stateId)).toEqual(
      economies.filter((entry) => entry.stateId !== player.stateId)
    );
  });

  it("rejects unaffordable actions and recovers political capital monthly", () => {
    const exhausted = { ...player, politicalCapital: 0 };
    expect(() => enactPlayerPolicy(exhausted, economies, governance, "decrease_public_spending")).toThrow();
    expect(recoverMonthlyPoliticalCapital(exhausted).politicalCapital).toBe(5);
    expect(recoverMonthlyPoliticalCapital({ ...player, politicalCapital: 100 }).politicalCapital).toBe(100);
  });
});
