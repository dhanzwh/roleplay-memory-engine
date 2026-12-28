# Performance notes for RoleplAI v5.0

The app's v5.0 performance pass includes one canonical engine-side optimization in `roleplayMemoryEngine.ts`.

During context assembly, exact-duplicate membership was already mapped by record ID, but each selected memory then searched the complete duplicate-cluster array again to recover source references. The engine now creates a cluster-ID map once per context build and uses constant-time lookups for selected records.

This does not change duplicate detection, source-reference aggregation, candidate ordering, review status, memory permissions, geographic locks, snapshot schema, or persisted data. The application vendor copy is updated byte-for-byte with this canonical source.

This is an implementation optimization, not a memory-engine schema or feature-version change.
