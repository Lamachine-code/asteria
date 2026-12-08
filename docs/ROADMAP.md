# Development roadmap

## Milestone 0 — technical foundation
- [x] Establish repository structure and domain boundaries.
- [x] Add deterministic seeded randomness.
- [x] Add a first geographic generation prototype.
- [x] Add tests for reproducibility and invariants.
- [x] Validate the first generator output visually; iterate on geological coherence.
- [ ] Decide the long-term spherical spatial representation.

## Milestone 1 — coherent fictional world
- [x] Prototype tectonic plates with deterministic placement and motion.
- [x] Derive first-order convergent, divergent and transform boundary effects.
- [x] Integrate tectonic stress into cell elevation.
- [x] Decouple continental/oceanic crust distribution from tectonic plate geometry (0.4.0 prototype).
- [x] Decouple emergent land from crust type with independent regional relief (0.4.1 prototype).
- [x] Add quantitative geography diagnostics: connected land components, coastline estimate, crust emergence/submergence and boundary elevation summaries.
- [x] Validate the first tectonic output and identify continental/relief shortcomings.
- [ ] Validate independent crust fields, coastlines, and continent morphology across diverse seeds/resolutions.
- [ ] Improve tectonic realism further: time-evolving plates, hotspot chains and physically richer subduction/rift systems.
- [ ] Climate, precipitation, rivers, lakes and biomes.
- [ ] Freshwater, arable land, ecological productivity and resource deposits.
- [ ] Settlement suitability and transport corridors.
- [ ] World-generation configuration and saved generator version.

## Milestone 2 — political geography
- [ ] Settlements and population centres.
- [ ] Cultural and linguistic regions without deterministic stereotypes.
- [ ] Historical state formation and borders.
- [ ] Sovereignty, administration and effective control as separate concepts.
- [ ] Dynamic subdivision of territory where simulation detail requires it.

## Milestone 3 — demographic and social simulation
- [ ] Age cohorts, births, deaths and migration.
- [ ] Health, education, employment and household well-being.
- [ ] Social groups, interests, trust and mobilization capacity.
- [ ] Recruitment pools and institutional workforce competition.

## Milestone 4 — institutions and politics
- [ ] State institutions and legal powers.
- [ ] Parties, elections, coalitions and opposition.
- [ ] Public opinion, media, speeches and political commitments.
- [ ] Protest, strikes, repression, coups and constitutional change.

## Milestone 5 — economy and infrastructure
- [ ] Firms, households, banks and public finances.
- [ ] Production chains, trade, prices and shortages.
- [ ] Energy, water, transport and communications networks.
- [ ] Debt, credit, sanctions and external dependencies.

## Milestone 6 — diplomacy, agents and security
- [ ] State strategic agents with persistent goals and memory.
- [ ] Diplomacy, treaties, alliances and negotiation.
- [ ] Intelligence, uncertainty and espionage.
- [ ] Military organizations, logistics and conflict resolution.

## Milestone 7 — research and technology
- [ ] Knowledge, materials, processes and capabilities.
- [ ] Research, experiments, failure and industrialization.
- [ ] Technology transfer, secrecy and industrial espionage.

## Milestone 8 — playable browser experience
- [ ] Strategic map and data-oriented interface.
- [ ] Pause, time controls, notifications and event history.
- [ ] Save/load and scenario setup.
- [ ] Natural-language command interface with validated action proposals.

Milestones will be refined as prototypes expose constraints. The order is intentional: later systems depend on reliable geography, population and institutions.
