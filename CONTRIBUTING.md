# Contributing

Thanks for helping improve Roleplay Memory Engine. This project prioritizes source fidelity, deterministic behavior, privacy boundaries, and honest verification.

## Before changing code

1. Read AGENT_TASK.md, AGENT_UPGRADE_GUIDE.md, and docs/INTEGRATION_SPEC.md.
2. Identify the exact target-version section in AGENT_UPGRADE_GUIDE.md. Earlier versions are dependencies to reuse, not features to reimplement.
3. Inspect the current implementation and tests. Do not assume that a design note proves a feature exists.
4. Search for existing files, functions, types, and tests before adding new ones. Prefer one canonical implementation over parallel helpers.
5. Keep the original user-authored lorebook read-only. Never commit it or generated private roleplay content.
6. Preserve existing public APIs and save compatibility unless a migration is explicitly included.
7. Update FILE_CATALOG.md whenever a file is added, removed, renamed, or its primary responsibility changes.

## Development

Requirements: Node.js 20+ and npm.

    npm install
    npm run check
    npm test

Generated JavaScript and declarations are written to dist/ and are ignored by Git.\n\nRun `npm run audit:repo` before committing. It checks for byte-identical files and repeated substantial TypeScript/JavaScript function bodies. Fix genuine duplicates by sharing the canonical implementation; do not silence the audit by excluding a reported file without a documented reason.

## Tests

- Use synthetic fixtures for deterministic unit tests.
- Include regression coverage for bug fixes.
- Keep character knowledge checks fail-closed.
- Test scene-relative time against the supplied fictional scene date, not the computer clock.
- Do not use the real lorebook in CI.
- Never claim Android, model, benchmark, or real-corpus verification unless it was actually run.

## Pull requests

Include the behavior changed and why, API or persistence changes, tests added and exact commands run, compatibility and migration notes, and known limitations.

Do not add a repository license or change the original lorebook without the owner's explicit decision.
