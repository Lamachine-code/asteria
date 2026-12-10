import type { InhabitedWorld } from "./inhabited-world.js";
import type { StateEconomy } from "./state-economy.js";
import type { RegimeType, StateGovernance } from "./state-governance.js";

export interface PlayerCharacter {
  readonly id: string;
  readonly stateId: string;
  readonly office: "party_leader";
  readonly partyId: string;
  /** Constitutional executive role is determined by the regime and current mandate. */
  readonly executiveRole: "president" | "prime_minister" | "head_of_government" | "opposition_leader" | null;
  readonly politicalCapital: number;
}

export type PlayerPolicyAction = "increase_public_spending" | "decrease_public_spending";

export interface PlayerPolicyResult {
  readonly player: PlayerCharacter;
  readonly economies: readonly StateEconomy[];
  readonly previousRate: number;
  readonly newRate: number;
  readonly implementationRate: number;
}

const POLICY_COST = 20;
const POLICY_STEP = 0.01;
const MIN_SPENDING_RATE = 0.08;
const MAX_SPENDING_RATE = 0.35;
const MAX_POLITICAL_CAPITAL = 100;

export function resolvePlayerExecutiveRole(regime: RegimeType, isGoverning: boolean): PlayerCharacter["executiveRole"] {
  if (!isGoverning) return "opposition_leader";
  if (regime === "presidential_republic") return "president";
  if (regime === "parliamentary_republic") return "prime_minister";
  return "head_of_government";
}

export function initializePlayer(
  inhabited: InhabitedWorld,
  parties: readonly { id: string; stateId: string; status: string }[] = [],
  regimes: readonly { stateId: string; regime: RegimeType }[] = []
): PlayerCharacter {
  const startingState = inhabited.states[0];
  if (!startingState) throw new Error("A player requires at least one state");
  const party = parties.find((entry) => entry.stateId === startingState.id && entry.status === "governing")
    ?? parties.find((entry) => entry.stateId === startingState.id);
  const regime = regimes.find((entry) => entry.stateId === startingState.id)?.regime ?? "transitional_council";
  return {
    id: `player-${startingState.id}`,
    stateId: startingState.id,
    office: "party_leader",
    partyId: party?.id ?? `${startingState.id}-party-civic`,
    executiveRole: resolvePlayerExecutiveRole(regime, party ? party.status === "governing" : true),
    politicalCapital: 60
  };
}

/** Estimate how much of a party-led government's directive the state can implement. */
export function estimatePolicyEffectiveness(governance: StateGovernance, governingSupport = 50, coalitionStability = 60): number {
  const legalAuthority: Record<StateGovernance["regime"], number> = {
    parliamentary_republic: 0.92, presidential_republic: 0.88, constitutional_monarchy: 0.78,
    absolute_monarchy: 0.52, one_party_state: 0.72, military_junta: 0.58, transitional_council: 0.62
  };
  const government = governance.institutions.find((entry) => entry.type === "government");
  const civilService = governance.institutions.find((entry) => entry.type === "civil_service");
  if (!government || !civilService) throw new Error("Government and civil service institutions are required");
  const governmentFactor = government.capacity * (0.5 + government.autonomy * 0.5);
  const administrationFactor = civilService.capacity * (0.5 + civilService.autonomy * 0.5);
  const mandateFactor = Math.max(0.85, Math.min(1.15, 0.85 + governingSupport / 333));
  const coalitionFactor = Math.max(0.9, Math.min(1.1, 0.9 + coalitionStability / 300));
  const effectiveness = legalAuthority[governance.regime] * (governmentFactor * 0.4 + administrationFactor * 0.6) * mandateFactor * coalitionFactor;
  return Math.max(0.1, Math.min(0.95, effectiveness));
}

/** A party-led government's directive is filtered through the state's legal and administrative capacity. */
export function enactPlayerPolicy(
  player: PlayerCharacter, economies: readonly StateEconomy[], governance: StateGovernance, action: PlayerPolicyAction, governingSupport = 50, coalitionStability = 60
): PlayerPolicyResult {
  if (player.politicalCapital < POLICY_COST) {
    throw new Error("Insufficient political capital to enact this policy");
  }
  const target = economies.find((entry) => entry.stateId === player.stateId);
  if (!target) throw new Error("The player's state economy is unavailable");

  if (governance.stateId !== player.stateId) throw new Error("The supplied institutions do not belong to the player state");
  const direction = action === "increase_public_spending" ? 1 : -1;
  const implementationRate = estimatePolicyEffectiveness(governance, governingSupport, coalitionStability);
  const nextRate = Math.round((target.publicSpendingRate + direction * POLICY_STEP * implementationRate) * 10_000) / 10_000;
  if (nextRate < MIN_SPENDING_RATE || nextRate > MAX_SPENDING_RATE) {
    throw new RangeError("The requested spending adjustment exceeds the permitted policy range");
  }

  return {
    player: { ...player, politicalCapital: player.politicalCapital - POLICY_COST },
    economies: economies.map((entry) => entry.stateId === player.stateId
      ? { ...entry, publicSpendingRate: nextRate }
      : entry),
    previousRate: target.publicSpendingRate,
    newRate: nextRate,
    implementationRate
  };
}

export function recoverMonthlyPoliticalCapital(player: PlayerCharacter): PlayerCharacter {
  return {
    ...player,
    politicalCapital: Math.min(MAX_POLITICAL_CAPITAL, player.politicalCapital + 5)
  };
}
