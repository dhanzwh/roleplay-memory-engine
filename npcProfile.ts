/** v4.6: canonical, source-backed NPC identity profiles. No campaign-specific characters are seeded here. */
import { buildLorebookCatalog } from './entityCatalog';
export type NpcProfileReviewStatus = 'candidate' | 'accepted' | 'disputed' | 'rejected' | 'archived';
export type NpcEvolutionField = 'role' | 'personality' | 'traits' | 'values' | 'motivations' | 'fears' | 'habits' | 'emotionalTriggers' | 'decisionStyle' | 'socialBehavior' | 'boundaries' | 'contradictions' | 'relationshipContext';
export type NpcEvolutionOperation = 'add' | 'remove' | 'replace';
export interface NpcIdentityProfile {
  characterId: string; displayName: string; aliases: string[]; role?: string;
  personality: string[]; traits: string[]; values: string[]; motivations: string[]; fears: string[];
  habits: string[]; emotionalTriggers: string[]; decisionStyle: string[]; socialBehavior: string[];
  boundaries: string[]; contradictions: string[]; relationshipContext: string[]; sourceRefs: string[];
  source: string; reviewStatus: NpcProfileReviewStatus; confidence: number; notes?: string;
}
export interface NpcProfileEvolution {
  id: string;
  characterId: string;
  field: NpcEvolutionField;
  operation: NpcEvolutionOperation;
  values: string[];
  effectiveFrom?: number;
  effectiveTo?: number;
  recordedAt: number;
  source: string;
  sourceEventIds: string[];
  confidence: number;
  reviewStatus: NpcProfileReviewStatus;
  note?: string;
}
export interface LegacyNpcProfileSnapshot { version: 1; profiles: NpcIdentityProfile[]; }
export interface NpcProfileSnapshot { version: 2; profiles: NpcIdentityProfile[]; evolutions: NpcProfileEvolution[]; }
const list = (v: unknown, max = 40): string[] => Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string').map(x => x.trim()).filter(Boolean).map(x => x.slice(0, 500)))].slice(0, max) : [];
const clone = (p: NpcIdentityProfile): NpcIdentityProfile => ({ ...p, aliases:[...p.aliases], personality:[...p.personality], traits:[...p.traits], values:[...p.values], motivations:[...p.motivations], fears:[...p.fears], habits:[...p.habits], emotionalTriggers:[...p.emotionalTriggers], decisionStyle:[...p.decisionStyle], socialBehavior:[...p.socialBehavior], boundaries:[...p.boundaries], contradictions:[...p.contradictions], relationshipContext:[...p.relationshipContext], sourceRefs:[...p.sourceRefs] });
const cloneEvolution = (e: NpcProfileEvolution): NpcProfileEvolution => ({ ...e, values:[...e.values], sourceEventIds:[...e.sourceEventIds] });
const EVOLUTION_FIELDS: NpcEvolutionField[] = ['role','personality','traits','values','motivations','fears','habits','emotionalTriggers','decisionStyle','socialBehavior','boundaries','contradictions','relationshipContext'];


/** Converts the existing deterministic character catalogue into review-only NPC profiles. */
export function createNpcProfileCandidatesFromLorebook(lorebookText: string): NpcIdentityProfile[] {
  const catalog = buildLorebookCatalog(lorebookText);
  return catalog.characters.map(character => {
    const facts = character.facts ?? [];
    const pick = (pattern: RegExp) => facts.filter(f => pattern.test(f)).slice(0, 12);
    return {
      characterId: character.id,
      displayName: character.name,
      aliases: character.aliases,
      role: character.role,
      personality: pick(/kepribadian|karakteristik|temperamen|sifat personal/i),
      traits: pick(/keahlian|kemampuan|profil|ciri khusus|karakteristik/i),
      values: pick(/nilai|prinsip|berkomitmen|mengutamakan|memegang teguh/i),
      motivations: pick(/tujuan|ambisi|ingin |menginginkan|bertekad|berkomitmen/i),
      fears: pick(/takut|khawatir|cemas|ketakutan/i),
      habits: pick(/menggemari|menyukai|suka |sering |terbiasa|hobi/i),
      emotionalTriggers: pick(/pemarah|gampang ngambek|sensitif|mudah tersinggung|posesif|protektif/i),
      decisionStyle: pick(/kalkulatif|analitis|rasional|presisi|tegas|pragmatis|dingin saat bertindak/i),
      socialBehavior: pick(/hangat|ramah|tertutup|loyal|setia|sopan|menghormati|sahabat/i),
      boundaries: [],
      contradictions: [],
      relationshipContext: character.relationships,
      sourceRefs: [character.source],
      source: `lorebook-catalog:${character.source}`,
      reviewStatus: 'candidate',
      confidence: character.confidence,
      notes: facts.join(' | ').slice(0, 2000),
    };
  });
}

export class NpcProfileRegistry {
  private profiles = new Map<string, NpcIdentityProfile>();
  private evolutions = new Map<string, NpcProfileEvolution>();

  upsert(input: NpcIdentityProfile): NpcIdentityProfile {
    if (!input.characterId?.trim() || !input.displayName?.trim() || !input.source?.trim()) throw new Error('NPC profiles require characterId, displayName, and source provenance.');
    if (!Number.isFinite(input.confidence) || input.confidence < 0 || input.confidence > 1) throw new Error('NPC profile confidence must be between zero and one.');
    const profile: NpcIdentityProfile = { ...input, characterId:input.characterId.trim(), displayName:input.displayName.trim().slice(0,160), aliases:list(input.aliases,30), personality:list(input.personality), traits:list(input.traits), values:list(input.values), motivations:list(input.motivations), fears:list(input.fears), habits:list(input.habits), emotionalTriggers:list(input.emotionalTriggers), decisionStyle:list(input.decisionStyle), socialBehavior:list(input.socialBehavior), boundaries:list(input.boundaries), contradictions:list(input.contradictions), relationshipContext:list(input.relationshipContext), sourceRefs:list(input.sourceRefs,100), source:input.source.slice(0,1000), notes:input.notes?.slice(0,2000) };
    this.profiles.set(profile.characterId, profile); return clone(profile);
  }
  get(characterId: string): NpcIdentityProfile | undefined { const p=this.profiles.get(characterId); return p ? clone(p) : undefined; }
  list(options: { reviewStatus?: NpcProfileReviewStatus } = {}): NpcIdentityProfile[] { return [...this.profiles.values()].filter(p => !options.reviewStatus || p.reviewStatus===options.reviewStatus).map(clone); }
  remove(characterId: string): boolean { return this.profiles.delete(characterId); }

  proposeEvolution(input: Omit<NpcProfileEvolution, 'reviewStatus' | 'recordedAt'> & { reviewStatus?: NpcProfileReviewStatus; recordedAt?: number }): NpcProfileEvolution {
    if (!this.profiles.has(input.characterId)) throw new Error(`Unknown NPC profile: ${input.characterId}`);
    if (!input.id.trim() || !input.source.trim()) throw new Error('NPC evolution requires a stable ID and source provenance.');
    if (this.evolutions.has(input.id)) throw new Error(`NPC evolution already exists: ${input.id}`);
    if (!EVOLUTION_FIELDS.includes(input.field)) throw new Error(`Unsupported NPC evolution field: ${input.field}`);
    if (!Number.isFinite(input.confidence) || input.confidence < 0 || input.confidence > 1) throw new Error('NPC evolution confidence must be between zero and one.');
    if (input.effectiveFrom !== undefined && !Number.isFinite(input.effectiveFrom)) throw new Error('effectiveFrom must be a finite story timestamp.');
    if (input.effectiveTo !== undefined && !Number.isFinite(input.effectiveTo)) throw new Error('effectiveTo must be a finite story timestamp.');
    if (input.effectiveFrom !== undefined && input.effectiveTo !== undefined && input.effectiveTo <= input.effectiveFrom) throw new Error('effectiveTo must be later than effectiveFrom.');
    const evolution: NpcProfileEvolution = { ...input, values:list(input.values), sourceEventIds:list(input.sourceEventIds,100), recordedAt:input.recordedAt ?? Date.now(), reviewStatus:input.reviewStatus ?? 'candidate', source:input.source.slice(0,1000), note:input.note?.slice(0,1000) };
    if (!evolution.values.length) throw new Error('NPC evolution requires at least one value.');
    this.evolutions.set(evolution.id, evolution);
    return cloneEvolution(evolution);
  }

  reviewEvolution(id: string, reviewStatus: NpcProfileReviewStatus): NpcProfileEvolution {
    const evolution = this.evolutions.get(id);
    if (!evolution) throw new Error(`Unknown NPC evolution: ${id}`);
    evolution.reviewStatus = reviewStatus;
    return cloneEvolution(evolution);
  }

  listEvolutions(options: { characterId?: string; reviewStatus?: NpcProfileReviewStatus } = {}): NpcProfileEvolution[] {
    return [...this.evolutions.values()]
      .filter(e => (!options.characterId || e.characterId === options.characterId) && (!options.reviewStatus || e.reviewStatus === options.reviewStatus))
      .sort((a,b) => (a.effectiveFrom ?? a.recordedAt) - (b.effectiveFrom ?? b.recordedAt) || a.id.localeCompare(b.id))
      .map(cloneEvolution);
  }

  renderForCharacter(characterId: string, asOf?: number): string {
    const base=this.profiles.get(characterId);
    if (!base || base.reviewStatus !== 'accepted') return `NPC IDENTITY (${characterId}): No accepted structured profile is available. Do not invent a fixed personality, biography, relationships, or private motivations; use only current-scene evidence and explicitly retrieved canon.`;
    const effective: NpcIdentityProfile = clone(base);
    const accepted = this.listEvolutions({characterId, reviewStatus:'accepted'}).filter(e => {
      if (asOf === undefined) return e.effectiveFrom === undefined && e.effectiveTo === undefined;
      return (e.effectiveFrom === undefined || e.effectiveFrom <= asOf) && (e.effectiveTo === undefined || asOf < e.effectiveTo);
    });
    for (const evolution of accepted) {
      if (evolution.field === 'role') {
        if (evolution.operation === 'remove') effective.role = undefined;
        else if (evolution.operation === 'replace') effective.role = evolution.values.join(', ');
        else effective.role = [effective.role, ...evolution.values].filter(Boolean).join('; ');
        continue;
      }
      const current = effective[evolution.field] as string[];
      const values = evolution.operation === 'replace' ? [...evolution.values] : evolution.operation === 'add' ? [...current, ...evolution.values] : current.filter(value => !evolution.values.includes(value));
      (effective as any)[evolution.field] = [...new Set(values)];
    }
    const sections: Array<[string,string[]]> = [['PERSONALITY',effective.personality],['TRAITS',effective.traits],['VALUES',effective.values],['MOTIVATIONS',effective.motivations],['FEARS',effective.fears],['HABITS',effective.habits],['EMOTIONAL TRIGGERS',effective.emotionalTriggers],['DECISION STYLE',effective.decisionStyle],['SOCIAL BEHAVIOR',effective.socialBehavior],['BOUNDARIES',effective.boundaries],['CONTRADICTIONS / NUANCE',effective.contradictions],['RELATIONSHIP CONTEXT',effective.relationshipContext]];
    const lines = [`NPC IDENTITY PROFILE: ${effective.displayName} (${effective.characterId})`, ...(effective.role ? [`ROLE: ${effective.role}`] : [])];
    for (const [label,values] of sections) if(values.length) lines.push(`${label}: ${values.join('; ')}`);
    if (accepted.length) lines.push('ACCEPTED CHARACTER EVOLUTION: ' + accepted.map(e => `${e.field} ${e.operation} [${e.values.join('; ')}; source=${e.source}; effectiveFrom=${e.effectiveFrom ?? 'unspecified'}]`).join(' | '));
    lines.push(`PROVENANCE: ${effective.source}; refs=${effective.sourceRefs.join(', ') || 'not supplied'}; confidence=${effective.confidence}`);
    lines.push('INTERPRETATION: Stable traits are tendencies, not deterministic scripts. Apply only accepted evolutions valid at the active fictional time. Candidates and disputed changes are not canon. Events may shape personality gradually; do not invent a character change without source-backed experience.');
    return lines.join('\\n');
  }

  toJSON(): NpcProfileSnapshot { return { version:2, profiles:this.list(), evolutions:this.listEvolutions() }; }
  static fromJSON(snapshot: NpcProfileSnapshot | LegacyNpcProfileSnapshot): NpcProfileRegistry {
    if(snapshot.version!==1 && snapshot.version!==2) throw new Error(`Unsupported NPC profile snapshot version: ${(snapshot as any).version}`);
    const r=new NpcProfileRegistry();
    for(const p of snapshot.profiles) r.upsert(p);
    if (snapshot.version === 2) for(const evolution of snapshot.evolutions ?? []) r.evolutions.set(evolution.id, cloneEvolution(evolution));
    return r;
  }
}
