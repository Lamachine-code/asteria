import { SeededRandom } from "./random.js";
import type { InhabitedWorld } from "./inhabited-world.js";
import type { StateEconomy } from "./state-economy.js";

export interface StatePoliticalClimate {
  readonly stateId: string;
  /** Public approval of the incumbent government, from 0 to 100. */
  readonly governmentApproval: number;
  /** Broad acceptance of the government's right to exercise power, from 0 to 100. */
  readonly governmentLegitimacy: number;
  /** Political pressure exerted by organized or emerging opposition, from 0 to 100. */
  readonly oppositionPressure: number;
  readonly lastMonthlyApprovalChange: number;
}

export interface PoliticalClimateSignals {
  readonly stateId: string;
  readonly weightedSatisfaction: number;
  readonly weightedMobilization: number;
}

export interface PartyClimateSignals {
  readonly stateId: string;
  readonly oppositionMobilization: number;
}

export interface PoliticalClimateUpdate {
  readonly climates: readonly StatePoliticalClimate[];
  readonly changes: readonly { stateId: string; approvalChange: number }[];
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

export function initializePoliticalClimates(world: InhabitedWorld): readonly StatePoliticalClimate[] {
  const random = new SeededRandom(`${world.sourceSeed}:political-climate-v1`);
  return world.states.map((state) => {
    const approval = Math.round(random.range(38, 72));
    return {
      stateId: state.id,
      governmentApproval: approval,
      governmentLegitimacy: Math.round(clamp(approval + random.range(-12, 12), 20, 85)),
      oppositionPressure: Math.round(clamp(100 - approval + random.range(-8, 8), 10, 75)),
      lastMonthlyApprovalChange: 0
    };
  });
}

/**
 * Monthly public reaction: the public-spending envelope acts as a rough proxy for
 * government action, while persistent fiscal imbalance creates pressure. This is an MVP proxy.
 */
export function updatePoliticalClimates(
  climates: readonly StatePoliticalClimate[],
  economies: readonly StateEconomy[],
  groupSignals: readonly PoliticalClimateSignals[] = [],
  partySignals: readonly PartyClimateSignals[] = []
): PoliticalClimateUpdate {
  const economyByState = new Map(economies.map((economy) => [economy.stateId, economy]));
  const signalsByState = new Map(groupSignals.map((signal) => [signal.stateId, signal]));
  const partyByState = new Map(partySignals.map((signal) => [signal.stateId, signal]));
  const changes: { stateId: string; approvalChange: number }[] = [];
  const updated = climates.map((climate) => {
    const economy = economyByState.get(climate.stateId);
    if (!economy) return climate;

    const revenue = Math.max(1, economy.lastMonthlyRevenue);
    const fiscalRatio = clamp(economy.lastMonthlyBalance / revenue, -0.5, 0.5);
    const serviceEffect = (economy.publicSpendingRate - 0.20) * 100 * 0.15;
    const groupSignal = signalsByState.get(climate.stateId);
    const groupEffect = groupSignal ? ((groupSignal.weightedSatisfaction - 50) * 0.025) - (groupSignal.weightedMobilization * 0.012) : 0;
    const partySignal = partyByState.get(climate.stateId);
    const partyEffect = partySignal ? (partySignal.oppositionMobilization - 50) * 0.012 : 0;
    const rawChange = serviceEffect + fiscalRatio * 4 + groupEffect - partyEffect * 0.25;
    const approvalChange = Math.round(clamp(rawChange, -3, 3) * 10) / 10;
    const governmentApproval = Math.round(clamp(climate.governmentApproval + approvalChange, 0, 100) * 10) / 10;
    const actualChange = Math.round((governmentApproval - climate.governmentApproval) * 10) / 10;
    changes.push({ stateId: climate.stateId, approvalChange: actualChange });

    return {
      ...climate,
      governmentApproval,
      governmentLegitimacy: Math.round(clamp(climate.governmentLegitimacy + actualChange * 0.3, 0, 100) * 10) / 10,
      oppositionPressure: Math.round(clamp(climate.oppositionPressure - actualChange * 0.6 + (groupSignal ? (groupSignal.weightedMobilization - 40) * 0.025 : 0) + (partySignal ? (partySignal.oppositionMobilization - 40) * 0.04 : 0), 0, 100) * 10) / 10,
      lastMonthlyApprovalChange: actualChange
    };
  });
  return { climates: updated, changes };
}
