import type { PoliticalParty } from "./political-parties.js";
import type { StateElectionSystem } from "./elections.js";
import type { PartyRelationMemory } from "./party-relations.js";
import type { CoalitionCommitment } from "./coalition-commitments.js";

export type CoalitionPoliticalStatus = "stable" | "strained" | "crisis";

export interface CoalitionPartySatisfaction {
  readonly partyId: string;
  readonly satisfaction: number;
}

export interface CoalitionDynamics {
  readonly stateId: string;
  readonly health: number;
  readonly status: CoalitionPoliticalStatus;
  readonly partySatisfaction: readonly CoalitionPartySatisfaction[];
}

const PROGRAM_AXES = [
  "publicSpending", "taxation", "socialProtection", "defense",
  "economicRegulation", "infrastructure"
] as const;
const round1 = (value: number) => Math.round(value * 10) / 10;
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

/**
 * Measures coalition pressure without forcing an automatic breakup.
 * Delivery is assessed collectively: an implementation shortfall is not attributed
 * to an individual party unless the engine has evidence of that party's conduct.
 */
export function assessCoalitionDynamics(
  systems: readonly StateElectionSystem[],
  parties: readonly PoliticalParty[],
  commitments: readonly CoalitionCommitment[],
  relations: readonly PartyRelationMemory[]
): readonly CoalitionDynamics[] {
  return systems.map((system) => {
    const members = system.governingPartyIds
      .map((id) => parties.find((party) => party.id === id))
      .filter((party): party is PoliticalParty => Boolean(party));
    if (!members.length) return {
      stateId: system.stateId, health: 0, status: "crisis" as const, partySatisfaction: []
    };

    const activeCommitments = commitments.filter((entry) =>
      entry.stateId === system.stateId && entry.status !== "suspended");
    const delivery = activeCommitments.length
      ? activeCommitments.reduce((sum, entry) => sum + (entry.status === "fulfilled" ? 100 : entry.progress), 0) / activeCommitments.length
      : 50;

    const partySatisfaction = members.map((party) => {
      const partners = members.filter((other) => other.id !== party.id);
      const trust = partners.length
        ? partners.reduce((sum, partner) => {
          const memory = relations.find((entry) =>
            entry.fromPartyId === party.id && entry.toPartyId === partner.id);
          return sum + (memory?.trust ?? 50) * 0.65 + (memory?.reliability ?? 50) * 0.35;
        }, 0) / partners.length
        : 50;
      const programmeDistance = system.coalitionProgram
        ? PROGRAM_AXES.reduce((sum, axis) =>
          sum + Math.abs(party.program[axis] - system.coalitionProgram![axis]), 0) / PROGRAM_AXES.length
        : 0;
      const satisfaction = round1(clamp(
        100 - programmeDistance * 0.55 - (100 - delivery) * 0.5 + (trust - 50) * 0.35,
        0, 100
      ));
      return { partyId: party.id, satisfaction };
    });

    const totalWeight = members.reduce((sum, party) => sum + Math.max(1, party.support), 0);
    const health = round1(partySatisfaction.reduce((sum, entry) => {
      const party = members.find((member) => member.id === entry.partyId)!;
      return sum + entry.satisfaction * Math.max(1, party.support) / totalWeight;
    }, 0));
    return {
      stateId: system.stateId,
      health,
      status: health < 40 ? "crisis" as const : health < 65 ? "strained" as const : "stable" as const,
      partySatisfaction
    };
  });
}

/** Stores the measured political health on each election system for the UI and save game. */
export function applyCoalitionDynamics(
  systems: readonly StateElectionSystem[],
  dynamics: readonly CoalitionDynamics[]
): readonly StateElectionSystem[] {
  return systems.map((system) => {
    const assessment = dynamics.find((entry) => entry.stateId === system.stateId);
    return assessment ? {
      ...system,
      coalitionHealth: assessment.health,
      coalitionStatus: assessment.status,
      partySatisfaction: assessment.partySatisfaction
    } : system;
  });
}


export type CoalitionPartyAction =
  | "cooperate"
  | "request_renegotiation"
  | "block_decisions"
  | "threaten_to_leave";

export interface CoalitionPartyResponse {
  readonly partyId: string;
  readonly action: CoalitionPartyAction;
  /** Consecutive monthly assessments spent in the current action. */
  readonly monthsInAction: number;
}

export interface CoalitionResponseChange {
  readonly stateId: string;
  readonly partyId: string;
  readonly previousAction: CoalitionPartyAction | null;
  readonly action: CoalitionPartyAction;
  readonly monthsInAction: number;
}

/**
 * Converts partner satisfaction into a gradual political response.
 * This records pressure and escalation; it deliberately does not force a departure.
 */
export function updateCoalitionResponses(
  systems: readonly StateElectionSystem[]
): {
  readonly systems: readonly StateElectionSystem[];
  readonly changes: readonly CoalitionResponseChange[];
} {
  const changes: CoalitionResponseChange[] = [];
  const updatedSystems = systems.map((system) => {
    const satisfaction = system.partySatisfaction ?? [];
    if (!system.governingPartyIds.length || !satisfaction.length) return system;

    const previous = system.coalitionResponses ?? [];
    const responses = system.governingPartyIds.flatMap((partyId) => {
      const assessment = satisfaction.find((entry) => entry.partyId === partyId);
      if (!assessment) return [];
      const prior = previous.find((entry) => entry.partyId === partyId);
      const action: CoalitionPartyAction = assessment.satisfaction < 35
        ? "threaten_to_leave"
        : assessment.satisfaction < 50
          ? "block_decisions"
          : assessment.satisfaction < 65
            ? "request_renegotiation"
            : "cooperate";
      const monthsInAction = prior?.action === action ? prior.monthsInAction + 1 : 1;
      if (prior ? prior.action !== action : action !== "cooperate") {
        changes.push({
          stateId: system.stateId,
          partyId,
          previousAction: prior?.action ?? null,
          action,
          monthsInAction
        });
      }
      return [{ partyId, action, monthsInAction }];
    });

    return { ...system, coalitionResponses: responses };
  });
  return { systems: updatedSystems, changes };
}
