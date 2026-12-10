import { describe, expect, it } from "vitest";
import { createNewSimulation } from "./simulation-runtime.js";
import {
  advanceCoalitionCommitments,
  initializeCoalitionCommitments,
  synchronizeCoalitionCommitments
} from "./coalition-commitments.js";

describe("coalition commitments", () => {
  it("creates four measurable commitments for each governing coalition", () => {
    const state = createNewSimulation("coalition-commitment-init");
    const records = initializeCoalitionCommitments(state.elections, state.politicalParties, state.economies);
    expect(records).toHaveLength(state.elections.reduce((sum, entry) => sum + (entry.governingPartyIds.length ? 4 : 0), 0));
    expect(records.every((entry) => entry.status === "active" && entry.target >= 0 && entry.target <= 100)).toBe(true);
  });

  it("tracks progress and records completion once", () => {
    const state = createNewSimulation("coalition-commitment-progress");
    const economy = state.economies[0]!;
    const election = state.elections.find((entry) => entry.stateId === economy.stateId)!;
    const parties = state.politicalParties.filter((party) => election.governingPartyIds.includes(party.id));
    const records = initializeCoalitionCommitments([election], parties, [economy], 0);
    const target = records[0]!.target;
    const axis = records[0]!.axis;
    const completedEconomy = { ...economy, policyImplementation: { ...economy.policyImplementation!, [axis]: target } };
    const first = advanceCoalitionCommitments(records, [completedEconomy], 30);
    expect(first.commitments[0]!.status).toBe("fulfilled");
    expect(first.commitments[0]!.progress).toBe(100);
    expect(first.relationEvents.length).toBe(parties.length * Math.max(0, parties.length - 1));
    const second = advanceCoalitionCommitments(first.commitments, [completedEconomy], 60);
    expect(second.relationEvents).toHaveLength(0);
  });

  it("does not reopen a completed agreement when the same coalition is re-elected", () => {
    const state = createNewSimulation("coalition-commitment-reelection");
    const economy = state.economies[0]!;
    const election = state.elections.find((entry) => entry.stateId === economy.stateId)!;
    const initial = initializeCoalitionCommitments([election], state.politicalParties, [economy]);
    const completed = initial.map((entry) => ({ ...entry, status: "fulfilled" as const, completedDay: 20 }));
    const unchanged = synchronizeCoalitionCommitments(completed, [election], state.politicalParties, [economy], 100);
    expect(unchanged).toEqual(completed);
  });

  it("suspends old commitments when coalition membership changes", () => {
    const state = createNewSimulation("coalition-commitment-change");
    const economy = state.economies[0]!;
    const election = state.elections.find((entry) => entry.stateId === economy.stateId)!;
    const initial = initializeCoalitionCommitments([election], state.politicalParties, [economy]);
    const replacement = state.politicalParties.find((party) =>
      party.stateId === election.stateId && !election.governingPartyIds.includes(party.id)
    );
    expect(replacement).toBeDefined();
    const changed = { ...election, governingPartyIds: [replacement!.id] };
    const updated = synchronizeCoalitionCommitments(initial, [changed], state.politicalParties, [economy], 100);
    expect(updated.filter((entry) => entry.status === "suspended")).toHaveLength(4);
    expect(updated.filter((entry) => entry.status === "active")).toHaveLength(4);
  });
});
