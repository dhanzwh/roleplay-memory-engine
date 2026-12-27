# v4.2: Relative Story Time and Scene-Anchored Recall

## Purpose

Roleplay dialogue often uses relative dates: yesterday, the day before yesterday, tomorrow, lusa, or a phrase such as "Sunday 12th". These expressions must refer to the fictional calendar of the active scene, not the date on the computer running the model.

The resolver lives in relativeStoryTime.ts. The engine uses it in RoleplayMemoryEngine.buildContext() and EpisodicMemoryStore.search().

## Host contract

The host application must pass the active scene's fictional date or timestamp:

    const context = engine.buildContext(latestRoleplayTurn, {
      storyTimeAnchor: {
        date: '2025-01-14',
        timeZone: 'Asia/Jakarta',
        sceneId: activeScene.id,
      },
      perspectiveCharacterIds: ['nadia'],
      strictKnowledge: true,
    });

- date is the active scene's calendar date in ISO YYYY-MM-DD form.
- Alternatively, pass storyTime as a Unix timestamp in milliseconds and provide the IANA timeZone.
- If the host has only a human-readable scene label, it may pass timeLabel, but the label must contain a complete ISO date. The engine deliberately refuses to infer the year or month from the machine clock.
- The fictional scene clock is authoritative. Do not pass message createdAt, database recordedAt, or the computer's current time as a substitute.

## Supported relative offsets

| Phrase | Offset from active scene |
|---|---:|
| yesterday / kemarin | -1 day |
| day before yesterday / kemarin lusa | -2 days |
| today / hari ini | 0 days |
| tomorrow / besok | +1 day |
| day after tomorrow / lusa | +2 days |
| next day after tomorrow | +3 days |

English and Indonesian variants are supported. Additional numeric phrases such as "two days ago", "dua hari lalu", and "in two days" are also recognized.

## Explicit date labels

When the active scene is Tuesday 14 January 2025, a source-backed event label "Sunday 12th" resolves to 12 January 2025. The explicit day number and month are the date anchor; a weekday mismatch is surfaced as a warning instead of silently discarding a potentially fictional calendar label.

If a source label omits the month or year and cannot be grounded in the active scene, it is not guessed.

## Retrieval behavior

1. The engine resolves date phrases in the latest turn against the active scene.
2. If the turn names a relative or explicit date, episodic retrieval is restricted to that date window.
3. If no date phrase is present and timeline context is enabled, the engine searches a bounded nearby window: -2, -1, 0, +1, +2, +3 days.
4. Episode matching uses numeric fictional timestamps when available. For older/manual events without numeric timestamps, a human-readable timeLabel such as "Sunday 12th" is resolved against the active scene.
5. Existing review-state, geography, and per-character knowledge filters still run before a memory enters the prompt.
6. Returned episodes receive a relative-day annotation, and the prompt receives a compact timeline directive.
7. Retrieval diagnostics expose lexical candidate counts, timeline candidate counts, merged event count, resolved references, and exact date windows.

## Nadia / Marriott regression example

Assume:

- Active scene: Tuesday 14 January 2025.
- Accepted event: a completed shared stay at Marriott Hotel Medan, labeled "Sunday 12th".
- Nadia is explicitly listed as a witness (or recipient/known character).
- The event has accepted review status.

The resolver maps Sunday 12th to 2025-01-12. The episode is eligible for Nadia's prompt and is annotated as day before yesterday / kemarin lusa. If Nadia is not explicitly allowed to know the event, strict knowledge mode blocks it even though the date and place match.

## API

- resolveStoryTimeText(text, anchor): resolves relative and explicit date phrases.
- resolveStoryTimeOffsets(offsets, anchor): creates exact calendar-day windows for nearby timeline retrieval.
- createStoryTimeRange(date, timeZone): creates a timezone-aware half-open day interval.
- renderStoryTimeDirective(resolution, sceneId): renders the date map for prompt assembly.
- MemoryContextOptions.storyTimeAnchor: supplies the host's active fictional clock.
- MemoryContextOptions.includeTimelineContext: disables nearby-day retrieval when desired.
- MemoryContextOptions.timelineOffsets: overrides the default nearby-day offsets.

## Important limitations

- The host application must supply the active scene clock and explicit character IDs. The engine cannot reliably infer a missing year/month or determine which NPC is speaking.
- An event must already exist in the episodic store with source provenance, review status, and explicit access grants. This upgrade does not automatically turn every chat sentence into accepted canon.
- Events with exact numeric timestamps are preferred. Human-readable labels are a compatibility path, not a replacement for structured story-time metadata.
- No real lorebook or Android device is used by the synthetic CI tests.
