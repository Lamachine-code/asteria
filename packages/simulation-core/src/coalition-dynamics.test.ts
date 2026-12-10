import { describe, expect, it } from "vitest";
import { applyCoalitionDynamics, assessCoalitionDynamics, updateCoalitionResponses } from "./coalition-dynamics.js";
import type { PoliticalParty } from "./political-parties.js";
import type { StateElectionSystem } from "./elections.js";
import type { CoalitionCommitment } from "./coalition-commitments.js";
import type { PartyRelationMemory } from "./party-relations.js";

function party(id: string, support: number, programValue = 50): PoliticalParty {
  return {
    id, stateId: "state-a", name: id, family: "civic", status: "governing",
    support, organization: 60, mobilization: 40, strategicFlexibility: 50,
    programRevision: 0, lastStrategyReviewDay: 0,
    lastProgramRevisionDay: null, lastProgramRevisionReason: null,
    ideology: {
      economicIntervention: 50, redistribution: 50, socialTraditionalism: 50,
      nationalSovereignty: 50, civilLiberties: 50, environmentalPriority: 50
    },
    program: {
      publicSpending: programValue, taxation: programValue, socialProtection: programValue,
      defense: programValue, economicRegulation: programValue, infrastructure: programValue
    }
  };
}

const system: StateElectionSystem = {
  stateId: "state-a", electionEligible: true, nextElectionDay: 100,
  lastElectionDay: 0, governingPartyIds: ["a", "b"], governmentSupport: 60,
  coalitionStability: 70,
  coalitionProgram: {
    publicSpending: 50, taxation: 50, socialProtection: 50,
    defense: 50, economicRegulation: 50, infrastructure: 50
  }
};

function commitment(progress: number): CoalitionCommitment {
  return {
    id: "commitment-a", stateId: "state-a", partyIds: ["a", "b"],
    axis: "socialProtection", target: 80, startingLevel: 20, currentLevel: 20 + progress * 0.6,
    progress, status: "active", createdDay: 0, completedDay: null
  };
}

describe("coalition dynamics", () => {
  it("reduces partner satisfaction when the common programme is poorly delivered", () => {
    const parties = [party("a", 30), party("b", 30)];
    const weak = assessCoalitionDynamics([system], parties, [commitment(0)], []);
    const strong = assessCoalitionDynamics([system], parties, [commitment(100)], []);
    expect(strong[0]!.health).toBeGreaterThan(weak[0]!.health);
  });

  it("uses directional trust and reliability when assessing each partner", () => {
    const parties = [party("a", 30), party("b", 30)];
    const trusted = assessCoalitionDynamics([system], parties, [], []);
    const distrustful = assessCoalitionDynamics([system], parties, [], [{
      fromPartyId: "a", toPartyId: "b", trust: 0, reliability: 0,
      agreements: 0, fulfilledCommitments: 0, breachedCommitments: 0,
      coalitionDepartures: 0, lastEventDay: 1, recentHistory: []
    } satisfies PartyRelationMemory]);
    expect(distrustful[0]!.partySatisfaction.find((entry) => entry.partyId === "a")!.satisfaction)
      .toBeLessThan(trusted[0]!.partySatisfaction.find((entry) => entry.partyId === "a")!.satisfaction);
  });

  it("escalates partner responses gradually and tracks consecutive months", () => {
    const pressured: StateElectionSystem = {
      ...system,
      partySatisfaction: [
        { partyId: "a", satisfaction: 30 },
        { partyId: "b", satisfaction: 58 }
      ]
    };
    const first = updateCoalitionResponses([pressured]);
    expect(first.changes).toHaveLength(2);
    expect(first.systems[0]!.coalitionResponses).toEqual([
      { partyId: "a", action: "threaten_to_leave", monthsInAction: 1 },
      { partyId: "b", action: "request_renegotiation", monthsInAction: 1 }
    ]);

    const second = updateCoalitionResponses(first.systems);
    expect(second.changes).toHaveLength(0);
    expect(second.systems[0]!.coalitionResponses?.[0]?.monthsInAction).toBe(2);

    const improved: StateElectionSystem = {
      ...second.systems[0]!,
      partySatisfaction: [
        { partyId: "a", satisfaction: 72 },
        { partyId: "b", satisfaction: 58 }
      ]
    };
    const recovery = updateCoalitionResponses([improved]);
    expect(recovery.changes).toHaveLength(1);
    expect(recovery.systems[0]!.coalitionResponses?.[0]?.action).toBe("cooperate");
  });

  it("stores health, status and individual satisfaction on the election system", () => {
    const parties = [party("a", 30), party("b", 30)];
    const assessment = assessCoalitionDynamics([system], parties, [], []);
    const updated = applyCoalitionDynamics([system], assessment);
    expect(updated[0]!.coalitionHealth).toBe(assessment[0]!.health);
    expect(updated[0]!.coalitionStatus).toBe(assessment[0]!.status);
    expect(updated[0]!.partySatisfaction).toHaveLength(2);
  });
});
