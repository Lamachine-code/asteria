import type { PoliticalParty } from "./political-parties.js";
import type { RegimeType } from "./state-governance.js";
import { calculateElectoralSupport } from "./voter-preferences.js";
import type { StateElectorate } from "./voter-preferences.js";

const START_DATE = "2000-01-01T00:00:00.000Z";
const ELECTORAL_REGIMES: readonly RegimeType[] = [
  "parliamentary_republic", "presidential_republic", "constitutional_monarchy"
];

export interface StateElectionSystem {
  readonly stateId: string;
  readonly electionEligible: boolean;
  readonly nextElectionDay: number | null;
  readonly lastElectionDay: number | null;
  readonly governingPartyIds: readonly string[];
  readonly governmentSupport: number;
  readonly coalitionStability: number;
}

export interface ElectionResult {
  readonly stateId: string;
  readonly winningPartyIds: readonly string[];
  readonly previousGovernmentPartyIds: readonly string[];
  readonly governmentSupport: number;
  readonly coalitionStability: number;
}

export interface ElectionResolution {
  readonly systems: readonly StateElectionSystem[];
  readonly parties: readonly PoliticalParty[];
  readonly results: readonly ElectionResult[];
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/** Computes the next four-year election date using the Gregorian calendar. */
export function nextElectionDay(afterDay: number): number {
  const date = new Date(START_DATE);
  date.setUTCDate(date.getUTCDate() + afterDay);
  date.setUTCFullYear(date.getUTCFullYear() + 4);
  return Math.round((date.getTime() - Date.parse(START_DATE)) / 86_400_000);
}

function coalitionFor(parties: readonly PoliticalParty[]): PoliticalParty[] {
  const eligible = parties
    .filter((party) => party.status !== "restricted")
    .slice()
    .sort((a, b) => b.support - a.support || a.id.localeCompare(b.id));
  const coalition: PoliticalParty[] = [];
  let support = 0;
  for (const party of eligible) {
    coalition.push(party);
    support += party.support;
    if (support >= 50) break;
  }
  return coalition;
}

function coalitionMetrics(coalition: readonly PoliticalParty[]): { support: number; stability: number } {
  const support = round1(coalition.reduce((sum, party) => sum + party.support, 0));
  const familyCount = new Set(coalition.map((party) => party.family)).size;
  const stability = round1(clamp(55 + (support - 50) * 0.65 - Math.max(0, coalition.length - 1) * 9
    + Math.max(0, familyCount - 1) * 2, 15, 95));
  return { support, stability };
}

/** Initializes election calendars and the current governing bloc for each state. */
export function initializeElectionSystems(
  regimes: readonly { stateId: string; regime: RegimeType }[],
  parties: readonly PoliticalParty[]
): readonly StateElectionSystem[] {
  return regimes.map(({ stateId, regime }) => {
    const stateParties = parties.filter((party) => party.stateId === stateId);
    const governing = stateParties.filter((party) => party.status === "governing");
    const metrics = coalitionMetrics(governing);
    const eligible = ELECTORAL_REGIMES.includes(regime);
    return {
      stateId,
      electionEligible: eligible,
      nextElectionDay: eligible ? nextElectionDay(0) : null,
      lastElectionDay: null,
      governingPartyIds: governing.map((party) => party.id),
      governmentSupport: metrics.support,
      coalitionStability: metrics.stability
    };
  });
}

/** Keeps the coalition mandate aligned with monthly changes in party support. */
export function refreshElectionSystems(
  systems: readonly StateElectionSystem[],
  parties: readonly PoliticalParty[]
): readonly StateElectionSystem[] {
  return systems.map((system) => {
    const coalition = parties.filter((party) => system.governingPartyIds.includes(party.id));
    const metrics = coalitionMetrics(coalition);
    return {
      ...system,
      governmentSupport: metrics.support,
      coalitionStability: metrics.stability
    };
  });
}

/** Resolves every election due on the current simulation day. */
export function resolveDueElections(
  systems: readonly StateElectionSystem[],
  parties: readonly PoliticalParty[],
  day: number,
  electorates: readonly StateElectorate[] = []
): ElectionResolution {
  const electionSupport = electorates.length ? calculateElectoralSupport(parties, electorates) : parties;
  const updatedSystems: StateElectionSystem[] = [];
  const updatedParties = [...electionSupport];
  const results: ElectionResult[] = [];

  for (const system of systems) {
    if (!system.electionEligible || system.nextElectionDay === null || system.nextElectionDay > day) {
      updatedSystems.push(system);
      continue;
    }
    const stateParties = updatedParties.filter((party) => party.stateId === system.stateId);
    const coalition = coalitionFor(stateParties);
    const winningIds = coalition.map((party) => party.id);
    const metrics = coalitionMetrics(coalition);
    for (let index = 0; index < updatedParties.length; index += 1) {
      const party = updatedParties[index]!;
      if (party.stateId !== system.stateId || party.status === "restricted") continue;
      updatedParties[index] = { ...party, status: winningIds.includes(party.id) ? "governing" : "opposition" };
    }
    const result: ElectionResult = {
      stateId: system.stateId,
      winningPartyIds: winningIds,
      previousGovernmentPartyIds: system.governingPartyIds,
      governmentSupport: metrics.support,
      coalitionStability: metrics.stability
    };
    results.push(result);
    updatedSystems.push({
      ...system,
      nextElectionDay: nextElectionDay(day),
      lastElectionDay: day,
      governingPartyIds: winningIds,
      governmentSupport: metrics.support,
      coalitionStability: metrics.stability
    });
  }

  return { systems: updatedSystems, parties: updatedParties, results };
}
