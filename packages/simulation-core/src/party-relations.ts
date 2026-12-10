export type PartyRelationEventType =
  | "coalition_formed"
  | "commitment_fulfilled"
  | "commitment_breached"
  | "coalition_left"
  | "public_support";

export interface PartyRelationMemory {
  readonly fromPartyId: string;
  readonly toPartyId: string;
  /** How much the observing party currently trusts this partner, 0..100. */
  readonly trust: number;
  /** How reliably the partner has honoured shared political commitments, 0..100. */
  readonly reliability: number;
  readonly agreements: number;
  readonly fulfilledCommitments: number;
  readonly breachedCommitments: number;
  readonly coalitionDepartures: number;
  readonly lastEventDay: number | null;
  /** Compact directional memory; detailed events remain in the simulation journal. */
  readonly recentHistory: readonly string[];
}

export interface PartyRelationEvent {
  readonly fromPartyId: string;
  readonly toPartyId: string;
  readonly type: PartyRelationEventType;
  readonly day: number;
  readonly summary: string;
}

const HISTORY_LIMIT = 5;
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const round1 = (value: number) => Math.round(value * 10) / 10;

/** Creates a separate initial judgement in each direction for every pair in a state. */
export function initializePartyRelationMemories(
  parties: readonly { readonly id: string; readonly stateId: string }[]
): readonly PartyRelationMemory[] {
  const memories: PartyRelationMemory[] = [];
  for (const observer of parties) {
    for (const partner of parties) {
      if (observer.id === partner.id || observer.stateId !== partner.stateId) continue;
      memories.push({
        fromPartyId: observer.id,
        toPartyId: partner.id,
        trust: 50,
        reliability: 50,
        agreements: 0,
        fulfilledCommitments: 0,
        breachedCommitments: 0,
        coalitionDepartures: 0,
        lastEventDay: null,
        recentHistory: []
      });
    }
  }
  return memories;
}

/** Applies one observed event to one party's directional view of another party. */
export function recordPartyRelationEvent(
  memories: readonly PartyRelationMemory[],
  event: PartyRelationEvent
): readonly PartyRelationMemory[] {
  if (event.fromPartyId === event.toPartyId) return memories;
  if (!Number.isInteger(event.day) || event.day < 0) throw new RangeError("Relation event day must be a non-negative integer");
  const index = memories.findIndex((entry) =>
    entry.fromPartyId === event.fromPartyId && entry.toPartyId === event.toPartyId
  );
  const current = index >= 0 ? memories[index]! : {
    fromPartyId: event.fromPartyId,
    toPartyId: event.toPartyId,
    trust: 50,
    reliability: 50,
    agreements: 0,
    fulfilledCommitments: 0,
    breachedCommitments: 0,
    coalitionDepartures: 0,
    lastEventDay: null,
    recentHistory: []
  };
  let trust = current.trust;
  let reliability = current.reliability;
  let agreements = current.agreements;
  let fulfilledCommitments = current.fulfilledCommitments;
  let breachedCommitments = current.breachedCommitments;
  let coalitionDepartures = current.coalitionDepartures;

  switch (event.type) {
    case "coalition_formed":
      agreements += 1;
      trust += 2;
      break;
    case "commitment_fulfilled":
      fulfilledCommitments += 1;
      reliability += 5;
      trust += 3;
      break;
    case "commitment_breached":
      breachedCommitments += 1;
      reliability -= 12;
      trust -= 9;
      break;
    case "coalition_left":
      coalitionDepartures += 1;
      trust -= 7;
      reliability -= 4;
      break;
    case "public_support":
      trust += 1;
      break;
  }

  const updated: PartyRelationMemory = {
    ...current,
    trust: round1(clamp(trust, 0, 100)),
    reliability: round1(clamp(reliability, 0, 100)),
    agreements,
    fulfilledCommitments,
    breachedCommitments,
    coalitionDepartures,
    lastEventDay: event.day,
    recentHistory: [...current.recentHistory, event.summary].slice(-HISTORY_LIMIT)
  };
  if (index < 0) return [...memories, updated];
  return memories.map((entry, entryIndex) => entryIndex === index ? updated : entry);
}

/** Returns the observer's view of a potential partner, never the reverse view. */
export function getPartyRelationMemory(
  memories: readonly PartyRelationMemory[],
  fromPartyId: string,
  toPartyId: string
): PartyRelationMemory | undefined {
  return memories.find((entry) => entry.fromPartyId === fromPartyId && entry.toPartyId === toPartyId);
}
