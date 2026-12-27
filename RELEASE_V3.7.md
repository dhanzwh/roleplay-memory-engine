# Release Manifest — v3.7

- Product: Roleplay Memory Intelligence Engine
- Release: v3.7
- Runtime: TypeScript / Node-compatible TypeScript build
- External model requirement: none for the included deterministic memory engine
- Network requirement: none
- Source-lorebook policy: immutable, read-only, excluded from this archive
- Integration guide: `AGENT_INTEGRATION_V3.7.md`
- Architecture guide: `MEMORY_ENGINE_DESIGN_V3.7.md`
- Main modules: `memoryIntelligence.ts`, `incrementalMemoryIndex.ts`, `roleplayMemoryEngine.ts`
- Existing shared-index integration: `contextPlanner.ts`
- Verification: strict TypeScript build, nine regression test programs, and synthetic 5.30 MB / 250k-context demo passed in this container
- Real-lorebook test: not run for this release because the original source file was not present in the uploaded v3.6 archive
