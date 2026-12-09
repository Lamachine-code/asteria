import { SeededRandom } from "./random.js";
import type { InhabitedWorld } from "./inhabited-world.js";
import type { PoliticalParty } from "./political-parties.js";
import type { StateEconomy } from "./state-economy.js";

export interface VoterPreferences {
  readonly economicIntervention: number;
  readonly redistribution: number;
  readonly socialTraditionalism: number;
  readonly nationalSovereignty: number;
  readonly civilLiberties: number;
  readonly environmentalPriority: number;
}

export interface VoterBloc {
  readonly id: string;
  readonly name: string;
  readonly populationShare: number;
  readonly turnoutPropensity: number;
  /** Actual preferences used by the election engine; not displayed to the player. */
  readonly underlyingPreferences: VoterPreferences;
  /** Public estimate available to political actors, deliberately noisy. */
  readonly estimatedPreferences: VoterPreferences;
}

export interface StateElectorate {
  readonly stateId: string;
  readonly blocs: readonly VoterBloc[];
  readonly politicalEngagement: number;
  readonly lastPreferenceShift: number;
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const round1 = (value: number) => Math.round(value * 10) / 10;
const round2 = (value: number) => Math.round(value * 100) / 100;
const AXES: readonly (keyof VoterPreferences)[] = [
  "economicIntervention", "redistribution", "socialTraditionalism",
  "nationalSovereignty", "civilLiberties", "environmentalPriority"
];
const DEFINITIONS = [
  { key: "public", name: "Services et protection sociale", anchor: [72, 78, 42, 42, 64, 62] },
  { key: "productive", name: "Activités productives et entrepreneurs", anchor: [28, 32, 48, 48, 62, 36] },
  { key: "territorial", name: "Territoires et communautés locales", anchor: [52, 48, 68, 72, 44, 48] },
  { key: "independent", name: "Électorat indépendant et diversifié", anchor: [50, 48, 50, 50, 58, 52] }
] as const;

function preference(random: SeededRandom, center: number): number {
  return round1(clamp(center + random.range(-17, 17), 0, 100));
}

export function initializeElectorates(world: InhabitedWorld): readonly StateElectorate[] {
  const random = new SeededRandom(`${world.sourceSeed}:electorates-v1`);
  return world.states.map((state) => {
    const rawShares = DEFINITIONS.map(() => random.range(0.65, 1.35));
    const total = rawShares.reduce((sum, value) => sum + value, 0);
    const shares = rawShares.map((value) => round1(value / total * 100));
    shares[3] = round1(100 - shares.slice(0, 3).reduce((sum, value) => sum + value, 0));
    const blocs = DEFINITIONS.map((definition, index): VoterBloc => {
      const underlyingPreferences = Object.fromEntries(AXES.map((axis, axisIndex) => [
        axis, preference(random, definition.anchor[axisIndex]!)
      ])) as unknown as VoterPreferences;
      const estimatedPreferences = Object.fromEntries(AXES.map((axis) => [
        axis, round1(clamp(underlyingPreferences[axis] + random.range(-12, 12), 0, 100))
      ])) as unknown as VoterPreferences;
      return {
        id: `${state.id}-electorate-${definition.key}`,
        name: definition.name,
        populationShare: shares[index]!,
        turnoutPropensity: round1(random.range(48, 82)),
        underlyingPreferences,
        estimatedPreferences
      };
    });
    return {
      stateId: state.id,
      blocs,
      politicalEngagement: round1(random.range(35, 75)),
      lastPreferenceShift: 0
    };
  });
}

/** Preferences drift slowly in response to lived economic conditions, without erasing durable social identities. */
export function updateElectorates(
  electorates: readonly StateElectorate[],
  economies: readonly StateEconomy[]
): readonly StateElectorate[] {
  const economyByState = new Map(economies.map((entry) => [entry.stateId, entry]));
  return electorates.map((electorate) => {
    const economy = economyByState.get(electorate.stateId);
    if (!economy) return electorate;
    const revenue = Math.max(1, economy.lastMonthlyRevenue);
    const fiscalPressure = clamp(-economy.lastMonthlyBalance / revenue, -0.5, 0.5);
    const servicePressure = clamp((economy.publicSpendingRate - 0.22) * 2.5, -0.5, 0.5);
    const shift = round1(clamp(fiscalPressure * 0.12 + servicePressure * 0.05, -0.1, 0.1));
    const blocs = electorate.blocs.map((bloc) => {
      const next = { ...bloc.underlyingPreferences };
      next.redistribution = round1(clamp(next.redistribution + shift, 0, 100));
      next.economicIntervention = round1(clamp(next.economicIntervention + shift * 0.7, 0, 100));
      // Public estimates follow social change with a delay; they never reveal the hidden distribution.
      const estimated = { ...bloc.estimatedPreferences };
      estimated.redistribution = round2(clamp(estimated.redistribution + shift * 0.45, 0, 100));
      estimated.economicIntervention = round2(clamp(estimated.economicIntervention + shift * 0.3, 0, 100));
      return { ...bloc, underlyingPreferences: next, estimatedPreferences: estimated };
    });
    return { ...electorate, blocs, lastPreferenceShift: shift };
  });
}

function ideologicalDistance(a: VoterPreferences, b: VoterPreferences): number {
  const weights: Record<keyof VoterPreferences, number> = {
    economicIntervention: 1.2, redistribution: 1.2, socialTraditionalism: 0.9,
    nationalSovereignty: 0.8, civilLiberties: 1, environmentalPriority: 0.9
  };
  const total = AXES.reduce((sum, axis) => sum + weights[axis], 0);
  return AXES.reduce((sum, axis) => sum + Math.abs(a[axis] - b[axis]) * weights[axis], 0) / total;
}

function partyProgramFit(party: PoliticalParty, preferences: VoterPreferences): number {
  const intervention = (party.program.publicSpending + party.program.economicRegulation) / 2;
  const redistribution = (party.program.socialProtection + party.program.taxation) / 2;
  return (Math.abs(intervention - preferences.economicIntervention) * 0.55
    + Math.abs(redistribution - preferences.redistribution) * 0.45);
}

/** Converts underlying voter preferences, turnout and party credibility into election support. */
export function calculateElectoralSupport(
  parties: readonly PoliticalParty[],
  electorates: readonly StateElectorate[]
): readonly PoliticalParty[] {
  const electorateByState = new Map(electorates.map((entry) => [entry.stateId, entry]));
  const result: PoliticalParty[] = [];
  const stateIds = [...new Set(parties.map((party) => party.stateId))];
  for (const stateId of stateIds) {
    const members = parties.filter((party) => party.stateId === stateId);
    const electorate = electorateByState.get(stateId);
    if (!electorate || members.length === 0) {
      result.push(...members);
      continue;
    }
    const raw = members.map((party) => {
      let votes = 0;
      for (const bloc of electorate.blocs) {
        const ideologicalFit = 1 - ideologicalDistance(party.ideology, bloc.underlyingPreferences) / 100;
        const programFit = 1 - partyProgramFit(party, bloc.underlyingPreferences) / 100;
        const credibility = 0.82 + party.organization / 250 + party.mobilization / 500;
        const restrictedPenalty = party.status === "restricted" ? 0.28 : 1;
        votes += bloc.populationShare * (0.62 * ideologicalFit + 0.38 * programFit)
          * (bloc.turnoutPropensity / 65) * (electorate.politicalEngagement / 55) * credibility * restrictedPenalty;
      }
      return Math.max(0.01, votes);
    });
    const total = raw.reduce((sum, value) => sum + value, 0);
    const shares = raw.map((value) => round1(value / total * 100));
    shares[shares.length - 1] = round1(shares[shares.length - 1]! + 100 - shares.reduce((sum, value) => sum + value, 0));
    result.push(...members.map((party, index) => ({ ...party, support: shares[index]! })));
  }
  return result;
}

/** Returns only public estimates, never the underlying voter preference distribution. */
export function getPublicElectorateEstimate(electorate: StateElectorate) {
  return electorate.blocs.map(({ id, name, populationShare, turnoutPropensity, estimatedPreferences }) => ({
    id, name, populationShare, turnoutPropensity, estimatedPreferences
  }));
}
