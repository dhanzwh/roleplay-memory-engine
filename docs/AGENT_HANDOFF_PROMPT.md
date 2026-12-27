# Handoff Prompt for the Coding Agent

You are working on the user's roleplay application. The canonical project requirements are in:

https://github.com/dhanzwh/roleplay-memory-engine

Before doing anything else:
1. Read the repository's `README.md`.
2. Read `AGENT_TASK.md` completely.
3. Read `docs/INTEGRATION_SPEC.md` completely.
4. Treat those files as binding project requirements, especially the immutable lorebook rule.
5. Inspect the host application's source code and all source files the user attaches in this conversation.

## Your task

Integrate the actual Roleplay Memory Engine source modules into the host application. The repository currently contains project documentation and requirements, not the complete implementation. Do not claim that a feature exists until you locate its implementation and tests.

Start with an inventory and integration report. Identify actual modules present, missing modules, host application integration points, runtime constraints, persistence/migration risks, and tests available. Do not make destructive changes during this first inspection.

Then propose and execute a staged integration:
- preserve the current working lexical retrieval baseline;
- integrate and test entity identity, geographic constraints, episodic identity, character knowledge isolation, causal provenance, temporal continuity, and character voice;
- parse user narration separately from quoted dialogue;
- add optional semantic/ColBERT retrieval only after verifying the exact model artifact, tokenizer contract, runtime compatibility, provenance, and license;
- keep semantic retrieval subordinate to hard identity and knowledge filters;
- add persistence, migrations, rollback, and diagnostics;
- test on synthetic fixtures first, and use the actual lorebook only as read-only input when the user supplies it.

## Absolute rule

The original lorebook must remain byte-for-byte unchanged. Never edit, normalize, reformat, split, or replace it. Store all derived indexes and metadata separately. Hash it before and after relevant operations. Never commit the lorebook or private roleplay data.

## Reporting

Do not claim compilation, tests, Android execution, model performance, or real-corpus quality unless you actually ran them. Separate verified results from assumptions and unverified prior design notes. Explain all changes and provide rollback steps.

The user may provide individual files instead of a ZIP. Work with the supplied files and preserve their relative paths where possible. If source modules are missing, report exactly which files are needed instead of fabricating them.

Begin by confirming that you have read the repository documents, then provide the inventory report before implementation.
