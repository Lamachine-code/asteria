import { describe, expect, it } from "vitest";
import {
  getPartyRelationMemory,
  initializePartyRelationMemories,
  recordPartyRelationEvent
} from "./party-relations.js";

describe("directional party relation memory", () => {
  it("initializes distinct directional views for parties in the same state", () => {
    const memories = initializePartyRelationMemories([
      { id: "a", stateId: "s" }, { id: "b", stateId: "s" }, { id: "c", stateId: "other" }
    ]);
    expect(memories).toHaveLength(2);
    expect(getPartyRelationMemory(memories, "a", "b")?.trust).toBe(50);
    expect(getPartyRelationMemory(memories, "b", "a")?.trust).toBe(50);
  });

  it("updates only the observing party's view", () => {
    const initial = initializePartyRelationMemories([
      { id: "a", stateId: "s" }, { id: "b", stateId: "s" }
    ]);
    const updated = recordPartyRelationEvent(initial, {
      fromPartyId: "a", toPartyId: "b", type: "commitment_breached", day: 42,
      summary: "B n'a pas respecté un engagement majeur."
    });
    expect(getPartyRelationMemory(updated, "a", "b")?.trust).toBe(41);
    expect(getPartyRelationMemory(updated, "a", "b")?.reliability).toBe(38);
    expect(getPartyRelationMemory(updated, "b", "a")?.trust).toBe(50);
  });

  it("retains only a compact recent history and counts outcomes", () => {
    let memories = initializePartyRelationMemories([{ id: "a", stateId: "s" }, { id: "b", stateId: "s" }]);
    for (let day = 1; day <= 8; day += 1) {
      memories = recordPartyRelationEvent(memories, {
        fromPartyId: "a", toPartyId: "b", type: "commitment_fulfilled", day, summary: "Engagement " + day
      });
    }
    const memory = getPartyRelationMemory(memories, "a", "b")!;
    expect(memory.fulfilledCommitments).toBe(8);
    expect(memory.recentHistory).toEqual(["Engagement 4", "Engagement 5", "Engagement 6", "Engagement 7", "Engagement 8"]);
    expect(memory.reliability).toBe(90);
  });

  it("does not create self-relations and rejects invalid event dates", () => {
    const initial = initializePartyRelationMemories([{ id: "a", stateId: "s" }]);
    expect(recordPartyRelationEvent(initial, {
      fromPartyId: "a", toPartyId: "a", type: "public_support", day: 1, summary: "self"
    })).toBe(initial);
    expect(() => recordPartyRelationEvent(initial, {
      fromPartyId: "a", toPartyId: "b", type: "public_support", day: -1, summary: "invalid"
    })).toThrow(RangeError);
  });
});
