import type { InhabitedWorld } from "./inhabited-world.js";
import type { StateEconomy } from "./state-economy.js";

export interface PlayerCharacter {
  readonly id: string;
  readonly stateId: string;
  readonly office: "finance_minister";
  readonly politicalCapital: number;
}

export type PlayerPolicyAction = "increase_public_spending" | "decrease_public_spending";

export interface PlayerPolicyResult {
  readonly player: PlayerCharacter;
  readonly economies: readonly StateEconomy[];
  readonly previousRate: number;
  readonly newRate: number;
}

const POLICY_COST = 20;
const POLICY_STEP = 0.01;
const MIN_SPENDING_RATE = 0.08;
const MAX_SPENDING_RATE = 0.35;
const MAX_POLITICAL_CAPITAL = 100;

export function initializePlayer(inhabited: InhabitedWorld): PlayerCharacter {
  const startingState = inhabited.states[0];
  if (!startingState) throw new Error("A player requires at least one state");
  return {
    id: `player-${startingState.id}`,
    stateId: startingState.id,
    office: "finance_minister",
    politicalCapital: 60
  };
}

/** A finance minister can make a small discretionary adjustment to the aggregate spending envelope. */
export function enactPlayerPolicy(
  player: PlayerCharacter,
  economies: readonly StateEconomy[],
  action: PlayerPolicyAction
): PlayerPolicyResult {
  if (player.politicalCapital < POLICY_COST) {
    throw new Error("Insufficient political capital to enact this policy");
  }
  const target = economies.find((entry) => entry.stateId === player.stateId);
  if (!target) throw new Error("The player's state economy is unavailable");

  const direction = action === "increase_public_spending" ? 1 : -1;
  const nextRate = Math.round((target.publicSpendingRate + direction * POLICY_STEP) * 10_000) / 10_000;
  if (nextRate < MIN_SPENDING_RATE || nextRate > MAX_SPENDING_RATE) {
    throw new RangeError("The requested spending adjustment exceeds the permitted policy range");
  }

  return {
    player: { ...player, politicalCapital: player.politicalCapital - POLICY_COST },
    economies: economies.map((entry) => entry.stateId === player.stateId
      ? { ...entry, publicSpendingRate: nextRate }
      : entry),
    previousRate: target.publicSpendingRate,
    newRate: nextRate
  };
}

export function recoverMonthlyPoliticalCapital(player: PlayerCharacter): PlayerCharacter {
  return {
    ...player,
    politicalCapital: Math.min(MAX_POLITICAL_CAPITAL, player.politicalCapital + 5)
  };
}
