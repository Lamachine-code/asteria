import { describe, expect, it } from "vitest";
import { populateWorld } from "./inhabited-world.js";
import { generateWorld } from "./world-generator.js";
import { initializeStateEconomies } from "./state-economy.js";
import {
  enactPlayerPolicy, initializePlayer, recoverMonthlyPoliticalCapital
} from "./player-agency.js";

describe("player political agency", () => {
  const inhabited = populateWorld(generateWorld({ seed: "player-agency-test" }));
  const economies = initializeStateEconomies(inhabited);
  const player = initializePlayer(inhabited);

  it("creates a finance minister with limited political capital in a real state", () => {
    expect(player.office).toBe("finance_minister");
    expect(inhabited.states.some((state) => state.id === player.stateId)).toBe(true);
    expect(player.politicalCapital).toBe(60);
  });

  it("enacts a bounded spending adjustment only in the player's state", () => {
    const result = enactPlayerPolicy(player, economies, "increase_public_spending");
    const updated = result.economies.find((entry) => entry.stateId === player.stateId)!;
    expect(updated.publicSpendingRate).toBeCloseTo(
      economies.find((entry) => entry.stateId === player.stateId)!.publicSpendingRate + 0.01
    );
    expect(result.player.politicalCapital).toBe(40);
    expect(result.economies.filter((entry) => entry.stateId !== player.stateId)).toEqual(
      economies.filter((entry) => entry.stateId !== player.stateId)
    );
  });

  it("rejects unaffordable actions and recovers political capital monthly", () => {
    const exhausted = { ...player, politicalCapital: 0 };
    expect(() => enactPlayerPolicy(exhausted, economies, "decrease_public_spending")).toThrow();
    expect(recoverMonthlyPoliticalCapital(exhausted).politicalCapital).toBe(5);
    expect(recoverMonthlyPoliticalCapital({ ...player, politicalCapital: 100 }).politicalCapital).toBe(100);
  });
});
