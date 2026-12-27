/**
 * v3.1 Narrative Continuity Engine
 *
 * Maintains mutable scene state separately from the immutable lorebook.
 * Intentions are recorded as pending; only explicit completed transitions
 * change location/activity. Presence never implies hearing or knowledge.
 */
import { parseRoleplayInput, type RoleplayInputAnalysis } from './roleplayInput';

export type SceneEventStatus = 'pending' | 'completed' | 'cancelled' | 'rewound';
export type SceneEventKind = 'intention' | 'arrival' | 'departure' | 'activity' | 'presence' | 'conversation' | 'custom';

export interface SceneCharacterState {
  characterId: string;
  locationId?: string;
  activity?: string;
  present: boolean;
  updatedByEvent: string;
}

export interface SceneEvent {
  id: string;
  kind: SceneEventKind;
  status: SceneEventStatus;
  actorIds: string[];
  targetLocationId?: string;
  description: string;
  createdAt: number;
  completedAt?: number;
  metadata?: Record<string, string | number | boolean | null>;
}

export interface SceneState {
  id: string;
  timeLabel?: string;
  locationId?: string;
  locationLabel?: string;
  activity?: string;
  characterStates: Record<string, SceneCharacterState>;
  activeEventIds: string[];
  revision: number;
}

export interface NarrativeSnapshot {
  version: 1;
  /** Immutable starting point used to replay the event log after rewind. */
  baseline: SceneState;
  scene: SceneState;
  events: SceneEvent[];
}

export interface TurnContinuityAnalysis {
  input: RoleplayInputAnalysis;
  /** Conservative hints only. Never auto-completes travel or other transitions. */
  intentions: string[];
  activityHints: string[];
}

const travelIntent = /\b(?:mau|ingin|pengen|akan|bakal|rencana(?:nya)?|berencana|going to|will|plan to)\b.{0,100}\b(?:pergi|berangkat|menuju|ke\s+[\p{L}][\p{L}\s-]{1,35}|go|leave|head to|travel)\b/iu;
const completedTravel = /\b(?:sudah|telah|akhirnya|now|arrived|tiba|sampai|memasuki|arrived at)\b.{0,90}\b(?:tiba|sampai|berada|memasuki|arrived|reached)\b/iu;

export function analyzeTurnContinuity(text: string): TurnContinuityAnalysis {
  const input = parseRoleplayInput(text);
  const all = input.segments.map(s => s.text).join(' ');
  const intentions: string[] = [];
  const activityHints: string[] = [];
  if (travelIntent.test(all)) intentions.push('possible-travel-intention');
  if (/\b(?:sarapan|makan pagi|breakfast)\b/i.test(all)) activityHints.push('breakfast');
  if (/\b(?:makan siang|lunch)\b/i.test(all)) activityHints.push('lunch');
  if (/\b(?:makan malam|dinner)\b/i.test(all)) activityHints.push('dinner');
  if (/\b(?:tidur|tertidur|sleep|sleeping)\b/i.test(all)) activityHints.push('sleeping');
  if (completedTravel.test(all)) activityHints.push('possible-arrival-mentioned');
  return { input, intentions, activityHints };
}

export class NarrativeContinuityEngine {
  private scene: SceneState;
  private readonly baseline: SceneState;
  private events = new Map<string, SceneEvent>();

  constructor(initial: Partial<SceneState> & { id: string }) {
    this.scene = {
      id: initial.id,
      timeLabel: initial.timeLabel,
      locationId: initial.locationId,
      locationLabel: initial.locationLabel,
      activity: initial.activity,
      characterStates: { ...(initial.characterStates ?? {}) },
      activeEventIds: [...(initial.activeEventIds ?? [])],
      revision: initial.revision ?? 0,
    };
    this.baseline = this.getState();
  }

  getState(): SceneState {
    return { ...this.scene, characterStates: Object.fromEntries(Object.entries(this.scene.characterStates).map(([k, v]) => [k, { ...v }])), activeEventIds: [...this.scene.activeEventIds] };
  }

  getEvent(id: string): SceneEvent | undefined {
    const event = this.events.get(id);
    return event ? { ...event, actorIds: [...event.actorIds], metadata: event.metadata ? { ...event.metadata } : undefined } : undefined;
  }

  /** Add a planned action without mutating current place or presence. */
  addIntention(input: { id: string; actorIds: string[]; description: string; targetLocationId?: string; metadata?: SceneEvent['metadata'] }): SceneEvent {
    return this.addEvent({ ...input, kind: 'intention', status: 'pending' });
  }

  /** Explicitly complete a departure. Location remains the old location until arrival. */
  depart(input: { id: string; actorIds: string[]; description: string; targetLocationId?: string }): SceneEvent {
    const event = this.addEvent({ ...input, kind: 'departure', status: 'completed', completedAt: Date.now() });
    for (const id of input.actorIds) {
      const old = this.scene.characterStates[id] ?? { characterId: id, present: true, updatedByEvent: event.id };
      this.scene.characterStates[id] = { ...old, present: false, activity: 'travelling', updatedByEvent: event.id };
    }
    this.scene.revision++;
    return event;
  }

  /** Arrival is a separate explicit event; no teleportation from an intention. */
  arrive(input: { id: string; actorIds: string[]; locationId: string; locationLabel?: string; description: string }): SceneEvent {
    const event = this.addEvent({ ...input, kind: 'arrival', status: 'completed', completedAt: Date.now(), targetLocationId: input.locationId, metadata: { locationLabel: input.locationLabel ?? null } });
    this.scene.locationId = input.locationId;
    this.scene.locationLabel = input.locationLabel;
    for (const id of input.actorIds) this.scene.characterStates[id] = { characterId: id, locationId: input.locationId, present: true, activity: 'arrived', updatedByEvent: event.id };
    this.scene.revision++;
    return event;
  }

  setPresence(input: { id: string; characterId: string; present: boolean; locationId?: string; description: string }): SceneEvent {
    const event = this.addEvent({ ...input, kind: 'presence', status: 'completed', actorIds: [input.characterId], completedAt: Date.now(), targetLocationId: input.locationId, metadata: { present: input.present } });
    const previous = this.scene.characterStates[input.characterId];
    this.scene.characterStates[input.characterId] = { characterId: input.characterId, locationId: input.locationId ?? previous?.locationId ?? this.scene.locationId, present: input.present, activity: previous?.activity, updatedByEvent: event.id };
    this.scene.revision++;
    return event;
  }

  setActivity(input: { id: string; actorIds: string[]; activity: string; description: string }): SceneEvent {
    const event = this.addEvent({ ...input, kind: 'activity', status: 'completed', completedAt: Date.now(), metadata: { activity: input.activity } });
    this.scene.activity = input.activity;
    for (const id of input.actorIds) {
      const old = this.scene.characterStates[id] ?? { characterId: id, present: true, updatedByEvent: event.id };
      this.scene.characterStates[id] = { ...old, activity: input.activity, updatedByEvent: event.id };
    }
    this.scene.revision++;
    return event;
  }

  completeIntention(eventId: string): SceneEvent {
    const event = this.events.get(eventId);
    if (!event || event.kind !== 'intention' || event.status !== 'pending') throw new Error(`No pending intention: ${eventId}`);
    event.status = 'completed';
    event.completedAt = Date.now();
    this.scene.revision++;
    return this.getEvent(eventId)!;
  }

  cancelIntention(eventId: string): boolean {
    const event = this.events.get(eventId);
    if (!event || event.kind !== 'intention' || event.status !== 'pending') return false;
    event.status = 'cancelled';
    this.scene.revision++;
    return true;
  }

  /** Rewind an event and restore the state by replaying remaining completed events. */
  rollbackEvent(eventId: string): boolean {
    const event = this.events.get(eventId);
    if (!event || event.status === 'rewound') return false;
    event.status = 'rewound';
    this.rebuildState();
    return true;
  }

  private addEvent(input: Omit<SceneEvent, 'createdAt'> & { createdAt?: number }): SceneEvent {
    if (this.events.has(input.id)) throw new Error(`Scene event already exists: ${input.id}`);
    const event: SceneEvent = { ...input, actorIds: [...input.actorIds], createdAt: input.createdAt ?? Date.now() };
    this.events.set(event.id, event);
    this.scene.activeEventIds.push(event.id);
    return this.getEvent(event.id)!;
  }

  private rebuildState(): void {
    const seed = this.baseline;
    const active = [...this.events.values()].filter(e => e.status === 'completed').sort((a, b) => a.createdAt - b.createdAt);
    const next: SceneState = { ...seed, characterStates: Object.fromEntries(Object.entries(seed.characterStates).map(([k, v]) => [k, { ...v }])), activeEventIds: active.map(e => e.id), revision: this.scene.revision + 1 };
    for (const e of active) {
      if (e.kind === 'arrival' && e.targetLocationId) {
        next.locationId = e.targetLocationId;
        next.locationLabel = typeof e.metadata?.locationLabel === 'string' ? e.metadata.locationLabel : next.locationLabel;
        for (const id of e.actorIds) next.characterStates[id] = { characterId: id, locationId: e.targetLocationId, present: true, activity: 'arrived', updatedByEvent: e.id };
      } else if (e.kind === 'departure') {
        for (const id of e.actorIds) next.characterStates[id] = { characterId: id, locationId: next.characterStates[id]?.locationId, present: false, activity: 'travelling', updatedByEvent: e.id };
      } else if (e.kind === 'presence') {
        for (const id of e.actorIds) next.characterStates[id] = { characterId: id, locationId: e.targetLocationId ?? next.locationId, present: Boolean(e.metadata?.present), updatedByEvent: e.id };
      } else if (e.kind === 'activity') {
        next.activity = e.metadata?.activity as string | undefined;
        for (const id of e.actorIds) next.characterStates[id] = { characterId: id, locationId: next.characterStates[id]?.locationId ?? next.locationId, present: next.characterStates[id]?.present ?? true, activity: next.activity, updatedByEvent: e.id };
      }
    }
    this.scene = next;
  }

  toJSON(): NarrativeSnapshot { return { version: 1, baseline: { ...this.baseline, characterStates: Object.fromEntries(Object.entries(this.baseline.characterStates).map(([k, v]) => [k, { ...v }])), activeEventIds: [...this.baseline.activeEventIds] }, scene: this.getState(), events: [...this.events.values()].map(e => ({ ...e, actorIds: [...e.actorIds], metadata: e.metadata ? { ...e.metadata } : undefined })) }; }
  static fromJSON(snapshot: NarrativeSnapshot): NarrativeContinuityEngine {
    if (snapshot.version !== 1) throw new Error(`Unsupported narrative snapshot version: ${(snapshot as any).version}`);
    const engine = new NarrativeContinuityEngine(snapshot.baseline ?? snapshot.scene);
    for (const event of snapshot.events) engine.events.set(event.id, { ...event, actorIds: [...event.actorIds] });
    engine.rebuildState();
    engine.scene.revision = snapshot.scene.revision;
    return engine;
  }
}
