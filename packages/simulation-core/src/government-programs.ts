import type { StateEconomy } from "./state-economy.js";
import type { PoliticalParty, PartyProgram } from "./political-parties.js";
import type { StateElectionSystem } from "./elections.js";
import type { StateGovernance, InstitutionType } from "./state-governance.js";

export interface GovernmentProgramChange {
  readonly stateId: string;
  readonly previousTaxRate: number;
  readonly taxRate: number;
  readonly previousPublicSpendingRate: number;
  readonly publicSpendingRate: number;
  /** Weighted resistance from coalition partners applying political pressure, 0..0.85. */
  readonly coalitionResistance: number;
  readonly blockingPartyIds: readonly string[];
  readonly implementationChanges: readonly {
    axis: "socialProtection" | "defense" | "economicRegulation" | "infrastructure";
    previous: number;
    current: number;
  }[];
}

export interface GovernmentProgramUpdate {
  readonly economies: readonly StateEconomy[];
  readonly changes: readonly GovernmentProgramChange[];
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const round4 = (value: number) => Math.round(value * 10_000) / 10_000;
const moveToward = (current: number, target: number, maxStep: number) =>
  current + clamp(target - current, -maxStep, maxStep);

/**
 * Converts the governing coalition's fiscal programme into gradual budget settings.
 * Programme commitments are political targets, not instant commands: the administration
 * moves tax and spending rates toward them at a deliberately limited monthly pace.
 */
export function applyGovernmentPrograms(
  economies: readonly StateEconomy[],
  parties: readonly PoliticalParty[],
  elections: readonly StateElectionSystem[],
  governance: readonly StateGovernance[] = []
): GovernmentProgramUpdate {
  const partiesById = new Map(parties.map((party) => [party.id, party]));
  const mandateByState = new Map(elections.map((entry) => [entry.stateId, entry]));
  const governanceByState = new Map(governance.map((entry) => [entry.stateId, entry]));
  const changes: GovernmentProgramChange[] = [];
  const updated = economies.map((economy) => {
    const mandate = mandateByState.get(economy.stateId);
    const governing = mandate
      ? mandate.governingPartyIds.map((id) => partiesById.get(id)).filter((party): party is PoliticalParty => Boolean(party))
      : parties.filter((party) => party.stateId === economy.stateId && party.status === "governing");
    if (governing.length === 0) return economy;

    const totalWeight = governing.reduce((sum, party) => sum + Math.max(1, party.support), 0);
    const responsePressure = governing.reduce((sum, party) => {
      const response = mandate?.coalitionResponses?.find((entry) => entry.partyId === party.id);
      const intensity = response?.action === "block_decisions" ? 0.85
        : response?.action === "threaten_to_leave" ? 0.55
          : response?.action === "request_renegotiation" ? 0.25 : 0;
      return sum + Math.max(1, party.support) * intensity;
    }, 0) / Math.max(1, totalWeight);
    const coalitionResistance = round4(clamp(responsePressure, 0, 0.85));
    const blockingPartyIds = governing
      .filter((party) => mandate?.coalitionResponses?.some((entry) => entry.partyId === party.id && entry.action === "block_decisions"))
      .map((party) => party.id);
    const weighted = (key: keyof PartyProgram) => mandate?.coalitionProgram?.[key]
      ?? governing.reduce((sum, party) => sum + party.program[key] * Math.max(1, party.support), 0) / totalWeight;

    // Keep the first economic model bounded while allowing programmes to create visibly
    // different fiscal trajectories. Values 0..100 map to plausible shares of GDP.
    const targetTaxRate = 0.13 + weighted("taxation") / 100 * 0.12;
    const targetSpendingRate = 0.12 + weighted("publicSpending") / 100 * 0.20;
    const taxRate = round4(clamp(moveToward(economy.taxRate, targetTaxRate, 0.0014 * (1 - coalitionResistance)), 0.13, 0.25));
    const publicSpendingRate = round4(clamp(moveToward(economy.publicSpendingRate, targetSpendingRate, 0.0014 * (1 - coalitionResistance)), 0.12, 0.32));
    const stateGovernance = governanceByState.get(economy.stateId);
    const institutionCapacity = (type: InstitutionType): number =>
      stateGovernance?.institutions.find((institution) => institution.type === type)?.capacity ?? 0.5;
    const capacityByAxis = {
      socialProtection: institutionCapacity("public_services"),
      defense: institutionCapacity("armed_forces"),
      economicRegulation: (institutionCapacity("civil_service") + institutionCapacity("government")) / 2,
      infrastructure: (institutionCapacity("civil_service") + institutionCapacity("public_services")) / 2
    };
    const implementation = economy.policyImplementation ?? {
      socialProtection: 0, defense: 0, economicRegulation: 0, infrastructure: 0
    };
    const axes = ["socialProtection", "defense", "economicRegulation", "infrastructure"] as const;
    const implementationChanges: { axis: typeof axes[number]; previous: number; current: number }[] = [];
    const nextImplementation = { ...implementation };
    for (const axis of axes) {
      const target = weighted(axis);
      const fiscalRatio = economy.lastMonthlyRevenue > 0
        ? clamp(0.72 + economy.lastMonthlyBalance / economy.lastMonthlyRevenue * 0.28, 0.45, 1.05)
        : 0.72;
      const maxStep = (0.35 + capacityByAxis[axis] * 1.15 * fiscalRatio) * (1 - coalitionResistance);
      const current = implementation[axis];
      const next = round4(clamp(moveToward(current, target, maxStep), 0, 100));
      nextImplementation[axis] = next;
      if (Math.abs(next - current) >= 0.05) implementationChanges.push({ axis, previous: current, current: next });
    }
    const hasFiscalChange = taxRate !== economy.taxRate || publicSpendingRate !== economy.publicSpendingRate;
    if (!hasFiscalChange && implementationChanges.length === 0) return economy;

    changes.push({
      stateId: economy.stateId,
      previousTaxRate: economy.taxRate,
      taxRate,
      previousPublicSpendingRate: economy.publicSpendingRate,
      publicSpendingRate,
      implementationChanges,
      coalitionResistance,
      blockingPartyIds
    });
    return { ...economy, taxRate, publicSpendingRate, policyImplementation: nextImplementation };
  });
  return { economies: updated, changes };
}
