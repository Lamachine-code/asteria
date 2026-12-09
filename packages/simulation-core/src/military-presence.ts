import { SeededRandom } from "./random.js";
import type { InhabitedWorld, Settlement } from "./inhabited-world.js";
import type { StateGovernance } from "./state-governance.js";
import type { StateEconomy } from "./state-economy.js";

export type MilitaryFormationType = "capital_guard" | "regional_command" | "border_force";

export interface MilitaryPresence {
  readonly stateId: string;
  readonly formations: readonly MilitaryFormation[];
  readonly totalPersonnel: number;
  readonly reservePersonnel: number;
  readonly readiness: number;
  readonly cohesion: number;
}

export interface MilitaryFormation {
  readonly id: string;
  readonly stateId: string;
  readonly settlementId: string;
  readonly cellId: number;
  readonly type: MilitaryFormationType;
  readonly personnel: number;
  readonly readiness: number;
}

/**
 * Initial military disposition, distinct from territorial sovereignty and
 * civil administration. Personnel are a coarse strategic abstraction, not
 * a detailed order of battle or a claim about real-world force structures.
 */
export function generateMilitaryPresence(
  inhabited: InhabitedWorld,
  governance: readonly StateGovernance[],
  economies: readonly StateEconomy[] = []
): readonly MilitaryPresence[] {
  if (governance.length !== inhabited.states.length
    || inhabited.states.some((state) => !governance.some((profile) => profile.stateId === state.id))) {
    throw new Error("Every state must have exactly one governance profile");
  }

  const random = new SeededRandom(`${inhabited.sourceSeed}:military-v1`);
  const governanceByState = new Map(governance.map((profile) => [profile.stateId, profile]));
  const economyByState = new Map(economies.map((economy) => [economy.stateId, economy]));
  const settlementsByState = new Map<string, Settlement[]>();
  for (const settlement of inhabited.settlements) {
    const entries = settlementsByState.get(settlement.stateId) ?? [];
    entries.push(settlement);
    settlementsByState.set(settlement.stateId, entries);
  }

  return inhabited.states.map((state) => {
    const profile = governanceByState.get(state.id)!;
    const armedForces = profile.institutions.find((institution) => institution.type === "armed_forces");
    const capacity = armedForces?.capacity ?? 0.4;
    const legitimacy = armedForces?.legitimacy ?? 0.5;
    const autonomy = armedForces?.autonomy ?? 0.5;
    const defenseExecution = Math.max(0, Math.min(1, (economyByState.get(state.id)?.policyImplementation?.defense ?? 0) / 100));
    const settlements = settlementsByState.get(state.id) ?? [];
    const capital = settlements.find((settlement) => settlement.id === state.capitalSettlementId);
    if (!capital) throw new Error(`State ${state.id} has no capital settlement`);

    const totalPersonnel = Math.max(250, Math.round(state.population
      * (0.004 + capacity * 0.009) * (0.88 + random.next() * 0.24)));
    const reservePersonnel = Math.round(totalPersonnel * (0.45 + random.next() * 0.35));
    const desiredFormations = Math.min(4, Math.max(1, settlements.length));
    const regionalSettlements = settlements
      .filter((settlement) => settlement.id !== capital.id)
      .sort((a, b) => b.population - a.population || a.id.localeCompare(b.id));
    const locations = [capital, ...regionalSettlements.slice(0, desiredFormations - 1)];

    const formations = locations.map((settlement, index): MilitaryFormation => ({
      id: `formation-${state.id}-${index + 1}`,
      stateId: state.id,
      settlementId: settlement.id,
      cellId: settlement.cellId,
      type: index === 0 ? "capital_guard"
        : index === locations.length - 1 ? "regional_command" : "border_force",
      personnel: Math.max(100, Math.round(totalPersonnel / locations.length
        * (0.85 + random.next() * 0.3))),
      readiness: Math.max(0, Math.min(1, 0.38 + capacity * 0.38
        + legitimacy * 0.08 + defenseExecution * 0.12 + (random.next() - 0.5) * 0.18))
    }));

    return {
      stateId: state.id,
      formations,
      totalPersonnel,
      reservePersonnel,
      readiness: Math.max(0, Math.min(1, 0.35 + capacity * 0.4 + defenseExecution * 0.12 + (random.next() - 0.5) * 0.16)),
      cohesion: Math.max(0, Math.min(1, 0.32 + legitimacy * 0.35 + autonomy * 0.2
        + (random.next() - 0.5) * 0.14))
    };
  });
}
