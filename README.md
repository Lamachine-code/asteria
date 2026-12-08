# Asteria

A browser-first, single-player geopolitical simulation built around a living, rules-driven world.

## Core principle

The simulation engine is authoritative. It owns world state, validates actions and computes consequences. Language models may interpret intentions and assist selected strategic decisions, but they never directly mutate the simulation state.

## Development status

Milestone 0 — technical foundation.

- Deterministic seeded randomness
- First geographic world-generation prototype
- Tests for reproducibility and geographic invariants
- Architecture and development roadmap

## Requirements

- Node.js 22+
- pnpm 9+

See [Architecture](docs/ARCHITECTURE.md) and [Roadmap](docs/ROADMAP.md).
