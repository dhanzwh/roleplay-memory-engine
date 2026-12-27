/** v3.3 Character Mind: subjective memories, beliefs, suspicions, goals, intentions, and emotions. */ // Identifies the module and its role in the simulation.

export type MindRecordKind = 'memory' | 'belief' | 'suspicion' | 'goal' | 'intention' | 'emotion' | 'opinion'; // Separates subjective mental content into explicit categories.
export type MindRecordStatus = 'active' | 'fulfilled' | 'abandoned' | 'retracted' | 'superseded'; // Tracks a mental record's lifecycle without deleting its history.
export interface CharacterMindRecord { // Defines one character-specific mental state record.
  id: string; // Stores a stable record identifier.
  characterId: string; // Identifies whose mind contains this record.
  kind: MindRecordKind; // Distinguishes memory, belief, suspicion, goal, intention, emotion, or opinion.
  content: string; // Stores the character's subjective wording or compact description.
  aboutEntityIds: string[]; // Links the thought to people, objects, organizations, or places.
  status: MindRecordStatus; // Indicates whether the record remains active or has changed.
  confidence: number; // Represents subjective conviction, not objective truth.
  source: string; // Identifies the event, dialogue, narration, or user canon that supports the record.
  sourceEventId?: string; // Links the record to a rewindable event when available.
  validFrom: number; // Stores when this mental state began in story time.
  recordedAt: number; // Stores when the application recorded the state.
  validTo?: number; // Stores when the mental state ended, if applicable.
  note?: string; // Preserves nuance such as uncertainty, mistaken belief, or emotional context.
} // Ends CharacterMindRecord.
export interface CharacterMindSnapshot { // Defines the persistence format for character minds.
  version: 1; // Identifies the snapshot schema version.
  records: CharacterMindRecord[]; // Stores all current and historical mental records.
  rewoundEventIds: string[]; // Stores event IDs whose associated mental records must remain revoked.
} // Ends CharacterMindSnapshot.
export interface MindQuery { // Defines filters for retrieving one character's mental state.
  characterId: string; // Requires a specific character perspective.
  kinds?: MindRecordKind[]; // Optionally restricts retrieval to selected mental categories.
  aboutEntityId?: string; // Optionally restricts records to one mentioned entity.
  includeInactive?: boolean; // Optionally includes fulfilled, abandoned, retracted, and superseded records.
  asOf?: number; // Optionally reconstructs mental state at a story timestamp.
} // Ends MindQuery.

const copyRecord = (record: CharacterMindRecord): CharacterMindRecord => ({ ...record, aboutEntityIds: [...record.aboutEntityIds] }); // Creates defensive copies of records and their entity arrays.
const validTime = (value: number, label: string): void => { if (!Number.isFinite(value)) throw new Error(`${label} must be a finite timestamp.`); }; // Rejects invalid timestamps before they enter persistence.

export class CharacterMindEngine { // Stores character-specific subjective mental records with event rollback support.
  private records = new Map<string, CharacterMindRecord>(); // Indexes mental records by stable ID.
  private rewoundEventIds = new Set<string>(); // Tracks rewound events so replayed/imported records cannot revive them.

  addRecord(input: Omit<CharacterMindRecord, 'status' | 'confidence' | 'recordedAt' | 'validFrom'> & { status?: MindRecordStatus; confidence?: number; recordedAt?: number; validFrom?: number }): CharacterMindRecord { // Adds one sourced mental state to a character's private mind.
    if (!input.characterId || !input.content.trim() || !input.source.trim()) throw new Error('A mind record requires characterId, content, and source.'); // Requires an owner, meaningful content, and provenance.
    if (this.records.has(input.id)) throw new Error(`Mind record already exists: ${input.id}`); // Prevents accidental duplicate mental records.
    const recordedAt = input.recordedAt ?? Date.now(); // Uses the supplied recording time or the current clock.
    const validFrom = input.validFrom ?? recordedAt; // Defaults story validity to the recording time when no story time is supplied.
    validTime(recordedAt, 'recordedAt'); // Validates the recording timestamp.
    validTime(validFrom, 'validFrom'); // Validates the story-validity timestamp.
    const confidence = input.confidence ?? 1; // Defaults subjective conviction to full confidence only when the caller omits it.
    if (confidence < 0 || confidence > 1) throw new Error('Mind record confidence must be between zero and one.'); // Enforces a normalized confidence range.
    if (input.sourceEventId && this.rewoundEventIds.has(input.sourceEventId)) throw new Error(`Cannot add a mind record from rewound event: ${input.sourceEventId}`); // Prevents a rewound scene from restoring stale thoughts.
    const record: CharacterMindRecord = { ...input, aboutEntityIds: [...input.aboutEntityIds], status: input.status ?? 'active', confidence, recordedAt, validFrom }; // Builds a detached, validated mental record.
    this.records.set(record.id, record); // Persists the new mental state in the character-specific store.
    return copyRecord(record); // Returns a defensive copy to the caller.
  } // Ends addRecord.

  query(query: MindQuery): CharacterMindRecord[] { // Retrieves only the selected character's own subjective state.
    if (!query.characterId) throw new Error('Mind queries must specify characterId to prevent cross-character mind leakage.'); // Requires perspective identity to prevent a shared-mind query.
    return [...this.records.values()].filter(record => { // Applies all filters without changing stored records.
      if (record.characterId !== query.characterId) return false; // Blocks mental records belonging to another character.
      if (query.kinds && !query.kinds.includes(record.kind)) return false; // Applies the optional mental-category filter.
      if (query.aboutEntityId && !record.aboutEntityIds.includes(query.aboutEntityId)) return false; // Applies the optional entity focus filter.
      if (record.sourceEventId && this.rewoundEventIds.has(record.sourceEventId)) return false; // Excludes thoughts created by a rewound event.
      if (!query.includeInactive && record.status !== 'active') return false; // Hides inactive records from ordinary character context.
      if (query.asOf !== undefined && (record.validFrom > query.asOf || (record.validTo !== undefined && query.asOf >= record.validTo))) return false; // Reconstructs the character's state at the requested story time.
      return true; // Keeps records that pass every perspective and timeline restriction.
    }).sort((a, b) => a.validFrom - b.validFrom).map(copyRecord); // Sorts by story time and returns defensive copies.
  } // Ends query.

  updateStatus(recordId: string, status: MindRecordStatus, source: string, timestamp = Date.now()): CharacterMindRecord { // Changes the lifecycle of a mental record without deleting it.
    const current = this.records.get(recordId); // Retrieves the existing mental record.
    if (!current) throw new Error(`Unknown mind record: ${recordId}`); // Rejects updates to nonexistent records.
    validTime(timestamp, 'timestamp'); // Validates the transition time.
    const updated: CharacterMindRecord = { ...current, status, source, recordedAt: timestamp, validTo: status === 'active' ? undefined : timestamp }; // Preserves the record while marking when it ceased to be active.
    this.records.set(recordId, updated); // Saves the revised lifecycle state.
    return copyRecord(updated); // Returns a detached updated record.
  } // Ends updateStatus.

  rollbackEvent(eventId: string): number { // Revokes all mental records whose provenance points to a rewound scene event.
    this.rewoundEventIds.add(eventId); // Marks the event as permanently excluded from the current timeline.
    let revoked = 0; // Counts how many mental records were affected.
    for (const [id, record] of this.records) { // Iterates over stored mental records to locate event-derived thoughts.
      if (record.sourceEventId !== eventId || record.status === 'retracted') continue; // Skips records unrelated to the event or already retracted.
      this.records.set(id, { ...record, status: 'retracted', validTo: Date.now(), source: `rollback:${eventId}` }); // Retains the record for audit while removing it from active character context.
      revoked += 1; // Increments the number of revoked records.
    } // Ends the rollback scan.
    return revoked; // Reports how many records were retracted.
  } // Ends rollbackEvent.

  renderForCharacter(characterId: string, asOf?: number): string { // Renders one character's subjective mental context without exposing other minds.
    const records = this.query({ characterId, asOf }); // Retrieves only this character's active records.
    if (!records.length) return `CHARACTER MIND (${characterId}): No structured subjective records are available; do not invent private memories or beliefs.`; // Prevents the model from filling missing mental state with fabricated memories.
    const lines = records.map(record => `- ${record.kind.toUpperCase()}: ${record.content} [subjective confidence=${record.confidence}; source=${record.source}]`); // Labels every record as subjective and includes its provenance.
    return [`CHARACTER MIND (${characterId}; subjective, not objective world truth):`, ...lines, 'RULE: A belief or suspicion is not a confirmed fact; a memory is limited to what this character actually experienced or learned.'].join('\n'); // Adds interpretation rules to the generated context.
  } // Ends renderForCharacter.

  toJSON(): CharacterMindSnapshot { // Serializes all mental records and rewind markers.
    return { version: 1, records: [...this.records.values()].map(copyRecord), rewoundEventIds: [...this.rewoundEventIds] }; // Returns a detached JSON-compatible snapshot.
  } // Ends toJSON.

  static fromJSON(snapshot: CharacterMindSnapshot): CharacterMindEngine { // Restores the character mind engine from persistence.
    if (snapshot.version !== 1) throw new Error(`Unsupported character mind version: ${snapshot.version}`); // Rejects unsupported snapshot versions.
    const engine = new CharacterMindEngine(); // Creates an empty engine for restoration.
    for (const eventId of snapshot.rewoundEventIds) engine.rewoundEventIds.add(eventId); // Restores rewind markers before mental records.
    for (const record of snapshot.records) engine.records.set(record.id, copyRecord(record)); // Restores each saved mental record as a detached copy.
    return engine; // Returns the restored character mind engine.
  } // Ends fromJSON.
} // Ends CharacterMindEngine.
