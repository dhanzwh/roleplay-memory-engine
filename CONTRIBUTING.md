# Contributing

Thanks for helping improve Roleplay Memory Engine. This project prioritizes source fidelity, deterministic behavior, privacy boundaries, and honest verification.

## Before changing code

1. Read AGENT_TASK.md and docs/INTEGRATION_SPEC.md.
2. Inspect the current implementation and tests. Do not assume that a design note proves a feature exists.
3. Keep the original user-authored lorebook read-only. Never commit it or generated private roleplay content.
4. Preserve existing public APIs and save compatibility unless a migration is explicitly included.

## Development

Requirements: Node.js 20+ and npm.

    npm install
    npm run check
    npm test

Generated JavaScript and declarations are written to dist/ and are ignored by Git.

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
