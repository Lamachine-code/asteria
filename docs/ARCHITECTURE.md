# Architecture

## The central rule

The simulation engine is the source of truth. The UI displays state and submits commands. AI agents propose decisions. Only validated engine operations can change the world.

```text
Browser client -> Application API -> Simulation engine -> Persistent world state
                         |
                         +-> Optional LLM intent/agent gateway
                              (structured proposals only)
```

## Planned layers

### Domain and simulation core
Pure TypeScript domain logic. No browser APIs, React, database driver or provider SDK. It must run in tests and headless simulations.

### World generation
A deterministic pipeline creates a fictional, Earth-like world from a seed and versioned generation parameters. Geography is generated and persisted once; it is not regenerated when a save is loaded.

The first prototype uses a regular latitude/longitude sample grid because it is easy to inspect and test. It is a scaffold, not a final spatial-topology decision. Area calculations, polar distortion, spatial queries and adaptive detail must be evaluated before large-scale simulation.

### Simulation scheduling
A hybrid time model is planned: the world advances in controlled steps, can be paused, and runs systems at different cadences. Important events can trigger immediate processing. Randomness must be reproducible and saved with the world.

### Agents and language models
LLMs interpret free-form intent and assist with selected strategic decisions. They return structured proposals. The engine validates those proposals. Routine behavior uses conventional algorithms. Calls are event-driven, not made on every simulation tick.

Provider credentials remain server-side. A provider abstraction will support hosted providers and local models without coupling the simulation to one vendor.

### Persistence
Saves will contain authoritative state, generator/simulation versions, random generator state, pending events, projects, negotiations and relevant agent memories.

## Initial technical direction

- TypeScript for shared domain contracts and server-side simulation.
- Browser UI separate from the simulation core.
- PixiJS is the leading candidate for strategic map rendering, subject to a performance prototype.
- PostgreSQL is the leading candidate for durable world and event storage.
- Server-side API and background worker own simulation execution.
- No LLM provider is required to run the basic simulation.

These are working defaults and can change when prototypes provide evidence.
