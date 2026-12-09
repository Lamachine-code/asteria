import { SeededRandom } from "./random.js";
import type { InhabitedWorld } from "./inhabited-world.js";
import type { StateEconomy } from "./state-economy.js";

export type PoliticalGroupType =
  | "public_service_constituencies"
  | "economic_organizations"
  | "territorial_interests";

export interface PoliticalInterestGroup {
  readonly id: string;
  readonly stateId: string;
  readonly type: PoliticalGroupType;
  readonly name: string;
  /** Relative ability to shape public decisions, 0..100. */
  readonly influence: number;
  /** Satisfaction with current government performance, 0..100. */
  readonly satisfaction: number;
  /** Readiness to coordinate collective pressure, 0..100. */
  readonly mobilization: number;
  /** Preferred public-spending share of GDP, used as a simple policy preference. */
  readonly preferredSpendingRate: number;
  readonly lastMonthlySatisfactionChange: number;
}

export interface PoliticalGroupUpdate {
  readonly groups: readonly PoliticalInterestGroup[];
  readonly stateSignals: readonly {
    stateId: string;
    weightedSatisfaction: number;
    weightedMobilization: number;
  }[];
}

const GROUPS: readonly {
  type: PoliticalGroupType;
  name: string;
  preferredMin: number;
  preferredMax: number;
}[] = [
  { type: "public_service_constituencies", name: "Usagers et défenseurs des services publics", preferredMin: 0.24, preferredMax: 0.34 },
  { type: "economic_organizations", name: "Organisations économiques", preferredMin: 0.13, preferredMax: 0.21 },
  { type: "territorial_interests", name: "Intérêts territoriaux et locaux", preferredMin: 0.19, preferredMax: 0.29 }
];

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

export function initializePoliticalGroups(world: InhabitedWorld): readonly PoliticalInterestGroup[] {
  const random = new SeededRandom(`${world.sourceSeed}:political-groups-v1`);
  return world.states.flatMap((state) => {
    const rawInfluence = GROUPS.map(() => random.range(0.7, 1.3));
    const total = rawInfluence.reduce((sum, value) => sum + value, 0);
    const normalizedInfluence = rawInfluence.map((value) => Math.round(value / total * 1000) / 10);
    normalizedInfluence[normalizedInfluence.length - 1] = Math.round((100 - normalizedInfluence.slice(0, -1).reduce((sum, value) => sum + value, 0)) * 10) / 10;
    return GROUPS.map((definition, index) => ({
      id: `${state.id}-group-${definition.type}`,
      stateId: state.id,
      type: definition.type,
      name: definition.name,
      influence: normalizedInfluence[index]!,
      satisfaction: Math.round(random.range(42, 68)),
      mobilization: Math.round(random.range(18, 48)),
      preferredSpendingRate: Math.round(random.range(definition.preferredMin, definition.preferredMax) * 1000) / 1000,
      lastMonthlySatisfactionChange: 0
    }));
  });
}

/** Updates organized interests after monthly accounts close; this is a deliberately coarse MVP constituency model. */
export function updatePoliticalGroups(
  groups: readonly PoliticalInterestGroup[],
  economies: readonly StateEconomy[]
): PoliticalGroupUpdate {
  const economyByState = new Map(economies.map((economy) => [economy.stateId, economy]));
  const updated = groups.map((group) => {
    const economy = economyByState.get(group.stateId);
    if (!economy) return group;

    const revenue = Math.max(1, economy.lastMonthlyRevenue);
    const fiscalHealth = clamp(0.5 + economy.lastMonthlyBalance / revenue, 0, 1);
    const preferenceGap = economy.publicSpendingRate - group.preferredSpendingRate;
    const policyFit = 1 - Math.min(1, Math.abs(preferenceGap) / 0.18);
    const implementation = economy.policyImplementation;
    const serviceExecution = implementation?.socialProtection ?? 0;
    const infrastructureExecution = implementation?.infrastructure ?? 0;
    const constituencyBenefit = group.type === "public_service_constituencies"
      ? serviceExecution * 0.12
      : group.type === "territorial_interests" ? infrastructureExecution * 0.12 : 0;
    const fiscalWeight = group.type === "economic_organizations" ? 0.65 : 0.35;
    const targetSatisfaction = clamp(policyFit * (1 - fiscalWeight) * 100 + fiscalHealth * fiscalWeight * 100 + constituencyBenefit, 0, 100);
    const rawChange = (targetSatisfaction - group.satisfaction) * 0.12;
    const satisfactionChange = Math.round(clamp(rawChange, -2.5, 2.5) * 10) / 10;
    const satisfaction = Math.round(clamp(group.satisfaction + satisfactionChange, 0, 100) * 10) / 10;
    const fiscalAdjustment = (fiscalHealth - 0.5) * fiscalWeight * 8;
    const mobilization = Math.round(clamp(group.mobilization - satisfactionChange * 0.7 - fiscalAdjustment, 0, 100) * 10) / 10;
    return { ...group, satisfaction, mobilization, lastMonthlySatisfactionChange: Math.round((satisfaction - group.satisfaction) * 10) / 10 };
  });

  const stateIds = [...new Set(updated.map((group) => group.stateId))];
  const stateSignals = stateIds.map((stateId) => {
    const members = updated.filter((group) => group.stateId === stateId);
    const totalInfluence = members.reduce((sum, group) => sum + group.influence, 0) || 1;
    return {
      stateId,
      weightedSatisfaction: members.reduce((sum, group) => sum + group.satisfaction * group.influence, 0) / totalInfluence,
      weightedMobilization: members.reduce((sum, group) => sum + group.mobilization * group.influence, 0) / totalInfluence
    };
  });
  return { groups: updated, stateSignals };
}
