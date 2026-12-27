# v4.2: Retrieval Evaluation and Observability

## Why

Retrieval quality should be measurable independently from prompt wording or a model's subjective response. v4.2 adds deterministic metrics and exposes temporal retrieval diagnostics without changing the original ranking model.

## Metrics

The retrievalEvaluation module computes:

- Precision@K
- Recall@K
- Mean Reciprocal Rank (MRR)
- Normalized Discounted Cumulative Gain (nDCG@K), including optional graded relevance
- first relevant rank
- missed relevant IDs
- unexpected top-K IDs

The set evaluator reports macro averages so a long query does not dominate the score simply because it has more labels.

## Example

    const report = evaluateRetrievalSet([
      {
        queryId: 'marriott-memory',
        retrievedIds: ['event-1', 'event-2', 'event-3'],
        relevantIds: ['event-2'],
      },
    ], 3);

Labels must come from a human-reviewed evaluation set. Never generate ground-truth labels from the model output being evaluated.

## Runtime diagnostics

RoleplayMemoryEngine.buildContext() returns retrievalDiagnostics:

- lexicalEpisodeHits: events found by ordinary query matching;
- timelineEpisodeHits: events found by resolved fictional date windows;
- mergedEpisodeHits: unique event IDs after combining both lanes;
- temporalReferences: explicit relative/calendar references found in the query;
- timelineDates: exact calendar dates searched.

These values make it possible to distinguish "the event was not in the candidate set" from "the event was retrieved but lost during later prompt budgeting."

## Evaluation discipline

- Use synthetic fixtures for unit tests.
- Keep real roleplay data private and out of CI.
- Use a fixed labelled test set and record its revision.
- Report per-query failures, not only aggregate averages.
- Split train/test by episode or source event to avoid leaking near-identical chunks between evaluation partitions.
- Do not claim a metric for the real lorebook until that corpus has been evaluated with permission.
