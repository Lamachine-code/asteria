import type { StateEconomy } from "./state-economy.js";
import type { StatePoliticalClimate } from "./political-climate.js";
import type { StateGovernance, InstitutionProfile } from "./state-governance.js";

const clamp01 = (value: number) => Math.max(0, Math.min(1, value));
const round = (value: number) => Math.round(value * 10_000) / 10_000;

/**
 * Slow monthly institutional drift. The model is deliberately conservative:
 * institutions adapt gradually to political legitimacy and fiscal conditions.
 */
export function updateInstitutionalGovernance(
  governance: readonly StateGovernance[],
  climates: readonly StatePoliticalClimate[],
  economies: readonly StateEconomy[]
): readonly StateGovernance[] {
  const climateByState = new Map(climates.map((entry) => [entry.stateId, entry]));
  const economyByState = new Map(economies.map((entry) => [entry.stateId, entry]));

  return governance.map((state) => {
    const climate = climateByState.get(state.stateId);
    const economy = economyByState.get(state.stateId);
    if (!climate || !economy) return state;

    const revenue = Math.max(1, economy.lastMonthlyRevenue);
    const fiscalHealth = Math.max(-1, Math.min(1, economy.lastMonthlyBalance / revenue));
    const approval = climate.governmentApproval / 100;
    const legitimacy = climate.governmentLegitimacy / 100;
    const spending = economy.publicSpendingRate;

    const institutions = state.institutions.map((institution): InstitutionProfile => {
      let capacityPressure = 0;
      let legitimacyTarget = legitimacy;
      let autonomyPressure = 0;

      switch (institution.type) {
        case "government":
          capacityPressure = fiscalHealth * 0.004 + (approval - 0.5) * 0.003;
          legitimacyTarget = approval * 0.65 + legitimacy * 0.35;
          autonomyPressure = (approval - 0.5) * 0.003;
          break;
        case "civil_service":
          capacityPressure = fiscalHealth * 0.004 + (spending - 0.2) * 0.008;
          autonomyPressure = fiscalHealth > 0 ? 0.0008 : -0.0008;
          break;
        case "public_services":
          capacityPressure = (spending - 0.2) * 0.012 + fiscalHealth * 0.002;
          legitimacyTarget = approval * 0.35 + legitimacy * 0.65;
          break;
        case "justice":
          legitimacyTarget = legitimacy * 0.8 + approval * 0.2;
          autonomyPressure = (legitimacy - 0.5) * 0.0015;
          break;
        case "police":
          legitimacyTarget = legitimacy * 0.55 + approval * 0.45;
          autonomyPressure = (approval - 0.5) * 0.001;
          break;
        case "armed_forces":
          legitimacyTarget = legitimacy * 0.7 + approval * 0.3;
          capacityPressure = fiscalHealth * 0.0015;
          break;
      }

      const legitimacyPressure = (legitimacyTarget - institution.legitimacy) * 0.012;
      return {
        ...institution,
        capacity: round(clamp01(institution.capacity + Math.max(-0.005, Math.min(0.005, capacityPressure)))),
        legitimacy: round(clamp01(institution.legitimacy + Math.max(-0.004, Math.min(0.004, legitimacyPressure)))),
        autonomy: round(clamp01(institution.autonomy + Math.max(-0.003, Math.min(0.003, autonomyPressure))))
      };
    });

    return { ...state, institutions };
  });
}
