

## 13. v4.2 scene-relative timeline and retrieval evaluation

The implementation in relativeStoryTime.ts resolves English and Indonesian relative-day expressions against the active fictional scene date. It does not use the computer clock.

The host request must pass storyTimeAnchor with either:
- date: ISO YYYY-MM-DD; or
- storyTime: Unix milliseconds plus an IANA timeZone.

The engine supports yesterday/kemarin (-1), day before yesterday/kemarin lusa (-2), today/hari ini (0), tomorrow/besok (+1), day after tomorrow/lusa (+2), and next day after tomorrow (+3), plus common numeric variants.

When the current query contains an explicit relative or calendar date, episodic retrieval searches that date window. Otherwise, a bounded nearby window (-2 through +3 days by default) makes recent and imminent episodes available for relevant recall. Episode labels such as "Sunday 12th" can be resolved against the active scene's month/year when no numeric story timestamp exists.

The timeline lane does not bypass:
- episode review lifecycle;
- canonical geography filters;
- explicit per-character knownBy/witnessedBy/toldTo access;
- the shared context token budget.

The engine returns a timeline directive and retrievalDiagnostics with lexical/timeline candidate counts and the exact date windows searched.

The retrievalEvaluation.ts module computes Precision@K, Recall@K, MRR, and nDCG@K from human-labelled query cases. It must not generate its own ground-truth labels. Synthetic CI fixtures are not a substitute for real-corpus evaluation.

See docs/RELATIVE_STORY_TIME_V4.2.md and docs/RETRIEVAL_EVALUATION.md for the host contract and limitations.
