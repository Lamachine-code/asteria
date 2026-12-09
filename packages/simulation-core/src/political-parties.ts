import { SeededRandom } from "./random.js";
import type { InhabitedWorld } from "./inhabited-world.js";
import type { RegimeType } from "./state-governance.js";
import type { StatePoliticalClimate } from "./political-climate.js";
import type { PoliticalClimateSignals } from "./political-climate.js";

export type PoliticalPartyStatus = "governing" | "opposition" | "restricted";
export type PoliticalPartyFamily = "civic" | "economic" | "territorial" | "establishment" | "reformist";

export interface PartyIdeology {
  /** Economic intervention, from market-oriented (0) to state-led (100). */
  readonly economicIntervention: number;
  /** Redistribution priority, from low (0) to high (100). */
  readonly redistribution: number;
  /** Social outlook, from progressive (0) to traditionalist (100). */
  readonly socialTraditionalism: number;
  /** National sovereignty priority, from internationalist (0) to sovereigntist (100). */
  readonly nationalSovereignty: number;
  /** Civil-liberties priority, from restrictive (0) to libertarian (100). */
  readonly civilLiberties: number;
  /** Environmental priority, from low (0) to high (100). */
  readonly environmentalPriority: number;
}

export interface PartyProgram {
  /** Policy commitments are normalized from 0 to 100. */
  readonly publicSpending: number;
  readonly taxation: number;
  readonly socialProtection: number;
  readonly defense: number;
  readonly economicRegulation: number;
  readonly infrastructure: number;
}

export interface PoliticalParty {
  readonly id: string;
  readonly stateId: string;
  readonly name: string;
  readonly family: PoliticalPartyFamily;
  readonly status: PoliticalPartyStatus;
  /** Estimated public support; party shares sum to 100 within each state. */
  readonly support: number;
  /** Organizational reach and ability to sustain political activity, 0..100. */
  readonly organization: number;
  /** Ability to mobilize supporters and apply pressure, 0..100. */
  readonly mobilization: number;
  /** Durable ideological identity; program revisions must remain broadly compatible. */
  readonly ideology: PartyIdeology;
  /** Current public policy platform, distinct from the party's ideological identity. */
  readonly program: PartyProgram;
  /** Willingness to compromise on program details without abandoning core identity. */
  readonly strategicFlexibility: number;
  /** Number of substantive program revisions since party creation. */
  readonly programRevision: number;
  /** Last day on which the party reviewed its strategy. */
  readonly lastStrategyReviewDay: number;
  /** Simulation day of the latest substantive programme revision. */
  readonly lastProgramRevisionDay: number | null;
  /** Public-facing explanation of the latest programme revision. */
  readonly lastProgramRevisionReason: string | null;
}

export interface PoliticalPartyStateSignal {
  readonly stateId: string;
  readonly governingSupport: number;
  readonly oppositionSupport: number;
  readonly oppositionMobilization: number;
}

export interface PoliticalPartyUpdate {
  readonly parties: readonly PoliticalParty[];
  readonly stateSignals: readonly PoliticalPartyStateSignal[];
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const round1 = (value: number) => Math.round(value * 10) / 10;

const PARTY_PROFILES: readonly { family: PoliticalPartyFamily; name: string }[] = [
  { family: "civic", name: "Union civique" },
  { family: "economic", name: "Alliance productive" },
  { family: "territorial", name: "Mouvement des territoires" }
];
 
const PARTY_DOCTRINES: Record<PoliticalPartyFamily, { ideology: PartyIdeology; program: PartyProgram; flexibility: number }> = {
  civic: {
    ideology: { economicIntervention: 52, redistribution: 54, socialTraditionalism: 42, nationalSovereignty: 45, civilLiberties: 72, environmentalPriority: 58 },
    program: { publicSpending: 58, taxation: 52, socialProtection: 62, defense: 48, economicRegulation: 54, infrastructure: 58 },
    flexibility: 68
  },
  economic: {
    ideology: { economicIntervention: 24, redistribution: 28, socialTraditionalism: 48, nationalSovereignty: 42, civilLiberties: 62, environmentalPriority: 38 },
    program: { publicSpending: 34, taxation: 32, socialProtection: 36, defense: 54, economicRegulation: 28, infrastructure: 62 },
    flexibility: 58
  },
  territorial: {
    ideology: { economicIntervention: 48, redistribution: 42, socialTraditionalism: 68, nationalSovereignty: 72, civilLiberties: 44, environmentalPriority: 46 },
    program: { publicSpending: 48, taxation: 46, socialProtection: 48, defense: 68, economicRegulation: 52, infrastructure: 74 },
    flexibility: 42
  },
  establishment: {
    ideology: { economicIntervention: 42, redistribution: 38, socialTraditionalism: 66, nationalSovereignty: 62, civilLiberties: 38, environmentalPriority: 34 },
    program: { publicSpending: 42, taxation: 42, socialProtection: 42, defense: 76, economicRegulation: 44, infrastructure: 62 },
    flexibility: 35
  },
  reformist: {
    ideology: { economicIntervention: 64, redistribution: 62, socialTraditionalism: 32, nationalSovereignty: 36, civilLiberties: 78, environmentalPriority: 76 },
    program: { publicSpending: 68, taxation: 58, socialProtection: 72, defense: 42, economicRegulation: 64, infrastructure: 56 },
    flexibility: 76
  }
};

/** Returns the durable programme baseline associated with a party family. */
export function getPartyDoctrineProgram(family: PoliticalPartyFamily): PartyProgram {
  return PARTY_DOCTRINES[family].program;
}

export function normalizePoliticalParties(parties: readonly PoliticalParty[]): readonly PoliticalParty[] {
  return parties.map((party) => {
    const doctrine = PARTY_DOCTRINES[party.family] ?? PARTY_DOCTRINES.civic;
    return {
      ...party,
      ideology: party.ideology ?? doctrine.ideology,
      program: party.program ?? doctrine.program,
      strategicFlexibility: party.strategicFlexibility ?? doctrine.flexibility,
      programRevision: party.programRevision ?? 0,
      lastStrategyReviewDay: party.lastStrategyReviewDay ?? 0,
      lastProgramRevisionDay: party.lastProgramRevisionDay ?? null,
      lastProgramRevisionReason: party.lastProgramRevisionReason ?? null
    };
  });
}

function statusFor(index: number, regime: RegimeType): PoliticalPartyStatus {
  if (regime === "one_party_state") return index === 0 ? "governing" : "restricted";
  if (regime === "military_junta") return index === 0 ? "governing" : "restricted";
  if (regime === "absolute_monarchy") return index === 0 ? "governing" : "restricted";
  return index === 0 ? "governing" : "opposition";
}

/** Creates three broad political organizations per state; names are intentionally generic MVP labels. */
export function initializePoliticalParties(
  world: InhabitedWorld,
  regimes: readonly { stateId: string; regime: RegimeType }[]
): readonly PoliticalParty[] {
  const random = new SeededRandom(`${world.sourceSeed}:political-parties-v1`);
  const regimeByState = new Map(regimes.map((entry) => [entry.stateId, entry.regime]));
  return world.states.flatMap((state) => {
    const regime = regimeByState.get(state.id) ?? "transitional_council";
    const weights = [random.range(0.9, 1.1), random.range(0.7, 1.2), random.range(0.6, 1.15)];
    const total = weights.reduce((sum, value) => sum + value, 0);
    const shares = weights.map((value) => round1(value / total * 100));
    shares[2] = round1(100 - shares[0]! - shares[1]!);
    return PARTY_PROFILES.map((profile, index) => ({
      id: `${state.id}-party-${profile.family}`,
      stateId: state.id,
      name: `${state.name} — ${profile.name}`,
      family: profile.family,
      status: statusFor(index, regime),
      support: shares[index]!,
      organization: Math.round(random.range(35, 78)),
      mobilization: Math.round(random.range(15, 55)),
      ideology: PARTY_DOCTRINES[profile.family].ideology,
      program: PARTY_DOCTRINES[profile.family].program,
      strategicFlexibility: PARTY_DOCTRINES[profile.family].flexibility,
      programRevision: 0,
      lastStrategyReviewDay: 0,
      lastProgramRevisionDay: null,
      lastProgramRevisionReason: null
    }));
  });
}

/**
 * Monthly party support reacts to government approval and organized constituencies.
 * Restricted parties retain support but convert less of it into public mobilization.
 */
export function updatePoliticalParties(
  parties: readonly PoliticalParty[],
  climates: readonly StatePoliticalClimate[],
  groupSignals: readonly PoliticalClimateSignals[] = []
): PoliticalPartyUpdate {
  const climateByState = new Map(climates.map((entry) => [entry.stateId, entry]));
  const groupsByState = new Map(groupSignals.map((entry) => [entry.stateId, entry]));
  const byState = new Map<string, PoliticalParty[]>();
  for (const party of parties) {
    const bucket = byState.get(party.stateId) ?? [];
    bucket.push(party);
    byState.set(party.stateId, bucket);
  }

  const updated: PoliticalParty[] = [];
  const stateSignals: PoliticalPartyStateSignal[] = [];
  for (const [stateId, members] of byState) {
    const climate = climateByState.get(stateId);
    if (!climate || members.length === 0) {
      updated.push(...members);
      continue;
    }
    const group = groupsByState.get(stateId);
    const groupMood = group ? (group.weightedSatisfaction - 50) / 50 : 0;
    const approvalMood = (climate.governmentApproval - 50) / 50;
    const currentSupport = members.filter((entry) => entry.status === "governing").reduce((sum, entry) => sum + entry.support, 0);
    const desiredGovernment = clamp(34 + approvalMood * 18 + groupMood * 7, 12, 68);
    const shift = clamp((desiredGovernment - currentSupport) * 0.08, -1.5, 1.5);
    const next = members.map((party) => {
      const delta = party.status === "governing"
        ? shift * party.support / Math.max(1, currentSupport)
        : -shift * party.support / Math.max(1, 100 - currentSupport);
      const support = round1(clamp(party.support + delta, 2, 90));
      const mobilizationFactor = party.status === "restricted" ? 0.35 : 1;
      const mobilization = round1(clamp(
        party.mobilization + (50 - climate.governmentApproval) * 0.025 * mobilizationFactor
          + (group ? (group.weightedMobilization - 40) * 0.015 : 0),
        0, 100
      ));
      return { ...party, support, mobilization };
    });
    const total = next.reduce((sum, party) => sum + party.support, 0) || 1;
    const normalized = next.map((party) => ({ ...party, support: round1(party.support / total * 100) }));
    const correction = round1(100 - normalized.reduce((sum, party) => sum + party.support, 0));
    if (normalized.length) normalized[normalized.length - 1] = { ...normalized[normalized.length - 1]!, support: round1(normalized[normalized.length - 1]!.support + correction) };
    updated.push(...normalized);
    const governing = normalized.filter((party) => party.status === "governing");
    const opposition = normalized.filter((party) => party.status === "opposition" || party.status === "restricted");
    stateSignals.push({
      stateId,
      governingSupport: round1(governing.reduce((sum, party) => sum + party.support, 0)),
      oppositionSupport: round1(opposition.reduce((sum, party) => sum + party.support, 0)),
      oppositionMobilization: round1(opposition.reduce((sum, party) => sum + party.support * party.mobilization * party.organization / 100, 0) / Math.max(1, opposition.reduce((sum, party) => sum + party.support, 0)))
    });
  }
  return { parties: updated, stateSignals };
}
