import { getPartyDoctrineProgram } from "./political-parties.js";
import type { PoliticalParty, PartyProgram, PartyIdeology } from "./political-parties.js";
import type { StateElectorate, VoterBloc, VoterPreferences } from "./voter-preferences.js";

export type PublicVoterBloc = Omit<VoterBloc, "underlyingPreferences">;
export type PublicStateElectorate = Omit<StateElectorate, "blocs"> & { readonly blocs: readonly PublicVoterBloc[] };

export interface PartyProgramRevision {
  readonly partyId: string;
  readonly stateId: string;
  readonly previousProgram: PartyProgram;
  readonly program: PartyProgram;
  readonly revision: number;
  readonly reason: string;
}

export interface PartyStrategyUpdate {
  readonly parties: readonly PoliticalParty[];
  readonly revisions: readonly PartyProgramRevision[];
}

const REVIEW_INTERVAL_DAYS = 180;
const MINIMUM_GAP = 5.5;
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const round1 = (value: number) => Math.round(value * 10) / 10;

const AXES: readonly (keyof VoterPreferences)[] = [
  "economicIntervention", "redistribution", "socialTraditionalism",
  "nationalSovereignty", "civilLiberties", "environmentalPriority"
];

function ideologicalDistance(a: PartyIdeology, b: VoterPreferences): number {
  const weights: Record<keyof VoterPreferences, number> = {
    economicIntervention: 1.2, redistribution: 1.2, socialTraditionalism: 0.9,
    nationalSovereignty: 0.8, civilLiberties: 1, environmentalPriority: 0.9
  };
  const total = AXES.reduce((sum, axis) => sum + weights[axis], 0);
  return AXES.reduce((sum, axis) => sum + Math.abs(a[axis] - b[axis]) * weights[axis], 0) / total;
}

function programFromPreferences(preferences: VoterPreferences): PartyProgram {
  return {
    publicSpending: round1(preferences.economicIntervention * 0.55 + preferences.redistribution * 0.45),
    taxation: round1(preferences.economicIntervention * 0.3 + preferences.redistribution * 0.7),
    socialProtection: round1(preferences.redistribution * 0.8 + preferences.economicIntervention * 0.2),
    defense: round1(preferences.nationalSovereignty * 0.65 + preferences.socialTraditionalism * 0.35),
    economicRegulation: round1(preferences.economicIntervention),
    infrastructure: round1(preferences.economicIntervention * 0.4 + preferences.nationalSovereignty * 0.35 + preferences.environmentalPriority * 0.25)
  };
}

function partyElectorateProfile(party: PoliticalParty, electorate: PublicStateElectorate): VoterPreferences {
  const weights = electorate.blocs.map((bloc) =>
    bloc.populationShare * Math.max(0.1, bloc.turnoutPropensity / 65)
      * Math.exp(-ideologicalDistance(party.ideology, bloc.estimatedPreferences) / 32)
  );
  const total = weights.reduce((sum, value) => sum + value, 0) || 1;
  return Object.fromEntries(AXES.map((axis) => [
    axis,
    electorate.blocs.reduce((sum, bloc, index) =>
      sum + bloc.estimatedPreferences[axis] * weights[index]!, 0) / total
  ])) as unknown as VoterPreferences;
}

/**
 * Parties periodically reassess their platform using public, imperfect voter estimates.
 * Ideology remains fixed; flexibility controls how far policy commitments can adapt.
 */
export function updatePartyStrategies(
  parties: readonly PoliticalParty[],
  electorates: readonly PublicStateElectorate[],
  day: number
): PartyStrategyUpdate {
  const electorateByState = new Map(electorates.map((entry) => [entry.stateId, entry]));
  const revisions: PartyProgramRevision[] = [];
  const updated = parties.map((party) => {
    const electorate = electorateByState.get(party.stateId);
    if (!electorate || day - party.lastStrategyReviewDay < REVIEW_INTERVAL_DAYS) return party;

    const publicProfile = partyElectorateProfile(party, electorate);
    const identityTarget = getPartyDoctrineProgram(party.family);
    const voterTarget = programFromPreferences(publicProfile);
    const flexibility = clamp(party.strategicFlexibility, 0, 100) / 100;
    const adaptationWeight = clamp(0.18 + flexibility * 0.32 + (party.support < 15 ? 0.06 : 0), 0.18, 0.55);
    const maxStep = 1.2 + flexibility * 3.2;
    const keys: readonly (keyof PartyProgram)[] = [
      "publicSpending",
      "taxation",
      "socialProtection",
      "defense",
      "economicRegulation",
      "infrastructure"
    ];
    const nextProgram = { ...party.program };
    let largestGap = 0;

    for (const key of keys) {
      const target = identityTarget[key] * (1 - adaptationWeight) + voterTarget[key] * adaptationWeight;
      const gap = target - party.program[key];
      largestGap = Math.max(largestGap, Math.abs(gap));
      if (Math.abs(gap) >= MINIMUM_GAP) {
        nextProgram[key] = round1(party.program[key] + clamp(gap, -maxStep, maxStep));
      }
    }

    if (largestGap < MINIMUM_GAP || keys.every((key) => nextProgram[key] === party.program[key])) {
      return { ...party, lastStrategyReviewDay: day };
    }

    const voterIdentityGap = AXES.reduce((sum, axis) =>
      sum + Math.abs(publicProfile[axis] - party.ideology[axis]), 0) / AXES.length;
    const reason = party.support < 15
      ? "Réponse à l’érosion du soutien électoral"
      : voterIdentityGap >= 18
        ? "Adaptation aux attentes des électeurs proches du parti"
        : "Ajustement progressif du programme";
    const program = nextProgram as PartyProgram;
    const revision = party.programRevision + 1;
    revisions.push({
      partyId: party.id,
      stateId: party.stateId,
      previousProgram: party.program,
      program,
      revision,
      reason
    });
    return {
      ...party,
      program,
      programRevision: revision,
      lastStrategyReviewDay: day,
      lastProgramRevisionDay: day,
      lastProgramRevisionReason: reason
    };
  });
  return { parties: updated, revisions };
}
