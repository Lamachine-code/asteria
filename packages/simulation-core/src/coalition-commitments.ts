import type { StateEconomy } from "./state-economy.js";
import type { PoliticalParty } from "./political-parties.js";
import type { StateElectionSystem } from "./elections.js";
import type { PartyRelationEvent } from "./party-relations.js";

export type CoalitionPolicyAxis = "socialProtection" | "defense" | "economicRegulation" | "infrastructure";

export interface CoalitionCommitment {
  readonly id: string;
  readonly stateId: string;
  readonly partyIds: readonly string[];
  readonly axis: CoalitionPolicyAxis;
  readonly target: number;
  readonly startingLevel: number;
  readonly currentLevel: number;
  readonly progress: number;
  readonly status: "active" | "fulfilled" | "suspended";
  readonly createdDay: number;
  readonly completedDay: number | null;
}

export interface CoalitionCommitmentUpdate {
  readonly commitments: readonly CoalitionCommitment[];
  readonly relationEvents: readonly PartyRelationEvent[];
}

const AXES: readonly CoalitionPolicyAxis[] = [
  "socialProtection", "defense", "economicRegulation", "infrastructure"
];
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const round1 = (value: number) => Math.round(value * 10) / 10;

function targetFor(axis: CoalitionPolicyAxis, partyIds: readonly string[], parties: readonly PoliticalParty[], agreedTarget?: number): number {
  if (typeof agreedTarget === "number") return agreedTarget;
  const members = partyIds.map((id) => parties.find((party) => party.id === id))
    .filter((party): party is PoliticalParty => Boolean(party));
  if (!members.length) return 0;
  const weight = members.reduce((sum, party) => sum + Math.max(1, party.support), 0);
  return members.reduce((sum, party) => sum + party.program[axis] * Math.max(1, party.support), 0) / weight;
}

/** Starts a common set of measurable commitments for each current governing coalition. */
export function initializeCoalitionCommitments(
  elections: readonly StateElectionSystem[],
  parties: readonly PoliticalParty[],
  economies: readonly StateEconomy[],
  day = 0
): readonly CoalitionCommitment[] {
  const commitments: CoalitionCommitment[] = [];
  for (const election of elections) {
    const partyIds = [...election.governingPartyIds].sort();
    if (!partyIds.length) continue;
    const economy = economies.find((entry) => entry.stateId === election.stateId);
    for (const axis of AXES) {
      const level = economy?.policyImplementation?.[axis] ?? 0;
      commitments.push({
        id: `coalition-${election.stateId}-${partyIds.join("+")}-${axis}-${day}`,
        stateId: election.stateId,
        partyIds,
        axis,
        target: round1(targetFor(axis, partyIds, parties, election.coalitionProgram?.[axis])),
        startingLevel: level,
        currentLevel: level,
        progress: 0,
        status: "active",
        createdDay: day,
        completedDay: null
      });
    }
  }
  return commitments;
}

/** Closes commitments from a former coalition and starts a fresh agreement after a change of partners. */
export function synchronizeCoalitionCommitments(
  commitments: readonly CoalitionCommitment[],
  elections: readonly StateElectionSystem[],
  parties: readonly PoliticalParty[],
  economies: readonly StateEconomy[],
  day: number
): readonly CoalitionCommitment[] {
  const latestByState = new Map<string, CoalitionCommitment>();
  for (const commitment of commitments) {
    const previous = latestByState.get(commitment.stateId);
    if (!previous || commitment.createdDay >= previous.createdDay) latestByState.set(commitment.stateId, commitment);
  }
  const activeByState = new Map([...latestByState].map(([stateId, latest]) => [
    stateId,
    latest.status === "suspended" ? "" : latest.partyIds.join("|")
  ]));
  const changedStates = elections.filter((election) =>
    (activeByState.get(election.stateId) ?? "") !== [...election.governingPartyIds].sort().join("|")
  );
  if (!changedStates.length) return commitments;
  const changedIds = new Set(changedStates.map((entry) => entry.stateId));
  const suspended = commitments.map((commitment) =>
    changedIds.has(commitment.stateId) && commitment.status === "active"
      ? { ...commitment, status: "suspended" as const }
      : commitment
  );
  return [...suspended, ...initializeCoalitionCommitments(changedStates, parties, economies, day)];
}

/** Measures delivery monthly. Only completed commitments improve partners' recorded reliability. */
export function advanceCoalitionCommitments(
  commitments: readonly CoalitionCommitment[],
  economies: readonly StateEconomy[],
  day: number
): CoalitionCommitmentUpdate {
  const relationEvents: PartyRelationEvent[] = [];
  const updated = commitments.map((commitment) => {
    if (commitment.status !== "active") return commitment;
    const economy = economies.find((entry) => entry.stateId === commitment.stateId);
    const currentLevel = economy?.policyImplementation?.[commitment.axis] ?? commitment.currentLevel;
    const distanceAtStart = Math.abs(commitment.target - commitment.startingLevel);
    const distanceNow = Math.abs(commitment.target - currentLevel);
    const progress = distanceAtStart < 0.1 ? 100 : round1(clamp((1 - distanceNow / distanceAtStart) * 100, 0, 100));
    const fulfilled = distanceNow <= 5;
    if (fulfilled) {
      for (const observerId of commitment.partyIds) {
        for (const partnerId of commitment.partyIds) {
          if (observerId === partnerId) continue;
          relationEvents.push({
            fromPartyId: observerId,
            toPartyId: partnerId,
            type: "commitment_fulfilled",
            day,
            summary: `La coalition a réalisé son engagement en matière de ${commitment.axis}.`
          });
        }
      }
    }
    return {
      ...commitment,
      currentLevel: round1(currentLevel),
      progress,
      status: fulfilled ? "fulfilled" as const : "active" as const,
      completedDay: fulfilled ? day : null
    };
  });
  return { commitments: updated, relationEvents };
}
