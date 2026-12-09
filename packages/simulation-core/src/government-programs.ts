import type { StateEconomy } from "./state-economy.js";
import type { PoliticalParty } from "./political-parties.js";
import type { StateElectionSystem } from "./elections.js";

export interface GovernmentProgramChange {
  readonly stateId: string;
  readonly previousTaxRate: number;
  readonly taxRate: number;
  readonly previousPublicSpendingRate: number;
  readonly publicSpendingRate: number;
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
  elections: readonly StateElectionSystem[]
): GovernmentProgramUpdate {
  const partiesById = new Map(parties.map((party) => [party.id, party]));
  const mandateByState = new Map(elections.map((entry) => [entry.stateId, entry]));
  const changes: GovernmentProgramChange[] = [];
  const updated = economies.map((economy) => {
    const mandate = mandateByState.get(economy.stateId);
    const governing = mandate
      ? mandate.governingPartyIds.map((id) => partiesById.get(id)).filter((party): party is PoliticalParty => Boolean(party))
      : parties.filter((party) => party.stateId === economy.stateId && party.status === "governing");
    if (governing.length === 0) return economy;

    const totalWeight = governing.reduce((sum, party) => sum + Math.max(1, party.support), 0);
    const weighted = (key: "taxation" | "publicSpending") =>
      governing.reduce((sum, party) => sum + party.program[key] * Math.max(1, party.support), 0) / totalWeight;

    // Keep the first economic model bounded while allowing programmes to create visibly
    // different fiscal trajectories. Values 0..100 map to plausible shares of GDP.
    const targetTaxRate = 0.13 + weighted("taxation") / 100 * 0.12;
    const targetSpendingRate = 0.12 + weighted("publicSpending") / 100 * 0.20;
    const taxRate = round4(clamp(moveToward(economy.taxRate, targetTaxRate, 0.0014), 0.13, 0.25));
    const publicSpendingRate = round4(clamp(moveToward(economy.publicSpendingRate, targetSpendingRate, 0.0014), 0.12, 0.32));
    if (taxRate === economy.taxRate && publicSpendingRate === economy.publicSpendingRate) return economy;

    changes.push({
      stateId: economy.stateId,
      previousTaxRate: economy.taxRate,
      taxRate,
      previousPublicSpendingRate: economy.publicSpendingRate,
      publicSpendingRate
    });
    return { ...economy, taxRate, publicSpendingRate };
  });
  return { economies: updated, changes };
}
