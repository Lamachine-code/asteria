import type { PoliticalParty, PartyProgram } from "./political-parties.js";
import type { PartyRelationMemory } from "./party-relations.js";

export interface PartyNegotiationConcession {
  readonly partyId: string;
  /** Share of negotiating influence, normalized to 100. */
  readonly influence: number;
  /** Average distance between the party's platform and the negotiated programme. */
  readonly programDistance: number;
  /** Average ideological distance from the other coalition partners. */
  readonly ideologicalDistance: number;
  readonly strategicFlexibility: number;
}

export interface CoalitionNegotiation {
  readonly partyIds: readonly string[];
  readonly support: number;
  readonly compromiseCost: number;
  readonly commonProgram: PartyProgram;
  readonly concessions: readonly PartyNegotiationConcession[];
  readonly rationale: string;
}

const PROGRAM_AXES = [
  "publicSpending", "taxation", "socialProtection", "defense", "economicRegulation", "infrastructure"
] as const;
const IDEOLOGY_AXES = [
  "economicIntervention", "redistribution", "socialTraditionalism",
  "nationalSovereignty", "civilLiberties", "environmentalPriority"
] as const;
const round1 = (value: number) => Math.round(value * 10) / 10;

function combinations<T>(items: readonly T[], size: number): T[][] {
  const result: T[][] = [];
  const visit = (start: number, chosen: T[]) => {
    if (chosen.length === size) { result.push(chosen); return; }
    for (let index = start; index <= items.length - (size - chosen.length); index += 1) {
      visit(index + 1, [...chosen, items[index]!]);
    }
  };
  visit(0, []);
  return result;
}

function commonProgram(parties: readonly PoliticalParty[]): PartyProgram {
  const totalSupport = parties.reduce((sum, party) => sum + party.support, 0);
  const leverage = (party: PoliticalParty) => Math.max(1, party.support)
    + (totalSupport - party.support < 50 ? 15 : 0);
  const weight = (party: PoliticalParty) => leverage(party) * (1 + (100 - party.strategicFlexibility) / 100);
  const totalWeight = parties.reduce((sum, party) => sum + weight(party), 0);
  const values = Object.fromEntries(PROGRAM_AXES.map((axis) => [
    axis,
    round1(parties.reduce((sum, party) => sum + party.program[axis] * weight(party), 0) / totalWeight)
  ])) as unknown as PartyProgram;
  return values;
}

function negotiationConcessions(parties: readonly PoliticalParty[]): PartyNegotiationConcession[] {
  const totalSupport = parties.reduce((sum, party) => sum + party.support, 0);
  const leverage = (party: PoliticalParty) => Math.max(1, party.support)
    + (totalSupport - party.support < 50 ? 15 : 0);
  const weight = (party: PoliticalParty) => leverage(party) * (1 + (100 - party.strategicFlexibility) / 100);
  const totalWeight = parties.reduce((sum, party) => sum + weight(party), 0) || 1;
  const programme = commonProgram(parties);
  return parties.map((party) => {
    const partners = parties.filter((other) => other.id !== party.id);
    const ideologicalDistance = partners.length
      ? round1(partners.reduce((sum, other) => sum
        + IDEOLOGY_AXES.reduce((axisSum, axis) => axisSum + Math.abs(party.ideology[axis] - other.ideology[axis]), 0)
          / IDEOLOGY_AXES.length, 0) / partners.length)
      : 0;
    const programDistance = round1(PROGRAM_AXES.reduce((sum, axis) =>
      sum + Math.abs(party.program[axis] - programme[axis]), 0) / PROGRAM_AXES.length);
    return {
      partyId: party.id,
      influence: round1(weight(party) / totalWeight * 100),
      programDistance,
      ideologicalDistance,
      strategicFlexibility: party.strategicFlexibility
    };
  });
}

function hasRedLineConflict(parties: readonly PoliticalParty[]): boolean {
  for (let i = 0; i < parties.length; i += 1) {
    for (let j = i + 1; j < parties.length; j += 1) {
      const a = parties[i]!;
      const b = parties[j]!;
      if (IDEOLOGY_AXES.some((axis) => Math.abs(a.ideology[axis] - b.ideology[axis]) >= 65)) return true;
      if (PROGRAM_AXES.some((axis) => Math.abs(a.program[axis] - b.program[axis]) >= 75)) return true;
    }
  }
  return false;
}

function negotiationCost(
  parties: readonly PoliticalParty[],
  relations: readonly PartyRelationMemory[]
): number {
  if (parties.length < 2) return 0;
  let ideology = 0;
  let programme = 0;
  let trustPenalty = 0;
  let reliabilityPenalty = 0;
  let pairs = 0;
  for (let i = 0; i < parties.length; i += 1) {
    for (let j = i + 1; j < parties.length; j += 1) {
      const a = parties[i]!;
      const b = parties[j]!;
      ideology += IDEOLOGY_AXES.reduce((sum, axis) => sum + Math.abs(a.ideology[axis] - b.ideology[axis]), 0) / IDEOLOGY_AXES.length;
      programme += PROGRAM_AXES.reduce((sum, axis) => sum + Math.abs(a.program[axis] - b.program[axis]), 0) / PROGRAM_AXES.length;
      const ab = relations.find((entry) => entry.fromPartyId === a.id && entry.toPartyId === b.id);
      const ba = relations.find((entry) => entry.fromPartyId === b.id && entry.toPartyId === a.id);
      trustPenalty += ((100 - (ab?.trust ?? 50)) + (100 - (ba?.trust ?? 50))) / 2;
      reliabilityPenalty += ((100 - (ab?.reliability ?? 50)) + (100 - (ba?.reliability ?? 50))) / 2;
      pairs += 1;
    }
  }
  const averageFlexibility = parties.reduce((sum, party) => sum + party.strategicFlexibility, 0) / parties.length;
  const ideologicalCost = ideology / pairs * 0.32;
  const programmeCost = programme / pairs * 0.38 * (1 - averageFlexibility / 150);
  const memoryCost = trustPenalty / pairs * 0.12 + reliabilityPenalty / pairs * 0.08;
  return round1(ideologicalCost + programmeCost + memoryCost);
}

/**
 * Finds the least costly viable agreement. Parliamentary support determines leverage,
 * while low flexibility protects a party's programme from excessive concessions.
 * This is a deterministic baseline; future LLM negotiation can propose terms, but the
 * simulation engine remains responsible for validating and applying the agreement.
 */
export function negotiateCoalition(
  candidates: readonly PoliticalParty[],
  relations: readonly PartyRelationMemory[] = []
): CoalitionNegotiation | null {
  const eligible = candidates.filter((party) => party.status !== "restricted")
    .slice().sort((a, b) => b.support - a.support || a.id.localeCompare(b.id));
  if (!eligible.length) return null;
  const viable: CoalitionNegotiation[] = [];
  for (let size = 1; size <= eligible.length; size += 1) {
    for (const group of combinations(eligible, size)) {
      const support = round1(group.reduce((sum, party) => sum + party.support, 0));
      if (support < 50 || hasRedLineConflict(group)) continue;
      const cost = negotiationCost(group, relations);
      const program = commonProgram(group);
      viable.push({
        partyIds: group.map((party) => party.id).sort(),
        support,
        compromiseCost: cost,
        commonProgram: program,
        concessions: negotiationConcessions(group),
        rationale: group.length === 1
          ? "Majorité obtenue sans partenaire."
          : `Accord négocié entre ${group.length} partis ; coût de compromis estimé à ${cost.toFixed(1)}.`
      });
    }
  }
  if (viable.length) {
    viable.sort((a, b) => a.compromiseCost - b.compromiseCost
      || a.partyIds.length - b.partyIds.length
      || (a.support - 50) - (b.support - 50)
      || a.partyIds.join("|").localeCompare(b.partyIds.join("|")));
    return viable[0]!;
  }
  // No bloc reaches a majority: the strongest eligible party forms a minority government.
  const leader = eligible[0]!;
  return {
    partyIds: [leader.id],
    support: round1(leader.support),
    compromiseCost: 0,
    commonProgram: commonProgram([leader]),
    concessions: negotiationConcessions([leader]),
    rationale: "Aucun accord majoritaire n'est possible ; le premier parti forme un gouvernement minoritaire."
  };
}
