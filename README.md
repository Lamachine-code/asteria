# Asteria

A browser-first, single-player geopolitical simulation built around a living, rules-driven world.

## Core principle

The simulation engine is the source of truth. It owns world state, validates actions and computes consequences. Language models may interpret intentions and assist selected strategic decisions, but they never directly mutate the simulation state.

## Development direction

The priority is a playable end-to-end MVP, not perfecting isolated prototypes. The MVP will let a player embody an individual political actor, govern within real institutional and social constraints, interact with autonomous states, experience political and economic consequences, and save/resume a persistent world.

The MVP includes simplified but functional versions of the core domains: geography and political map, population and society, institutions and politics, economy, diplomacy, security/conflict, autonomous actors, time progression and persistence. Advanced simulation depth is explicitly staged after the first playable release.

## Current status

- Repository and initial simulation-core structure established.
- Deterministic seeded randomness implemented.
- Geographic generator prototype 0.4.1 implemented and tested by the developer.
- Quantitative geography diagnostics implemented.
- Roadmap refocused around concrete milestones and a playable MVP.
- Initial inhabited world, institutions, military presence, cultural/language groups and political SVG export implemented.
- First responsive browser interface implemented: interactive political/biome map and state intelligence panels.
- Current focus: turn the strategic-map prototype into a complete playable simulation loop.

See [Architecture](docs/ARCHITECTURE.md) and [Roadmap](docs/ROADMAP.md).

## Requirements

- Node.js 22+
- pnpm 9+


## Run the browser interface

From the repository root:

```bash
pnpm install
pnpm dev
```

Open the local Vite address printed in the terminal. To test from another device on the same network, use the computer's LAN address and port 5173. The first interface currently runs the deterministic demo world in-browser and provides political/biome map selection plus state, institution, society and defense panels.
