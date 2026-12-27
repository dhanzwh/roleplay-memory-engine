/** v4.6: canonical, source-backed NPC identity profiles. No campaign-specific characters are seeded here. */
import { buildLorebookCatalog } from './entityCatalog';
export type NpcProfileReviewStatus = 'candidate' | 'accepted' | 'disputed' | 'rejected' | 'archived';
export interface NpcIdentityProfile {
  characterId: string; displayName: string; aliases: string[]; role?: string;
  personality: string[]; traits: string[]; values: string[]; motivations: string[]; fears: string[];
  habits: string[]; emotionalTriggers: string[]; decisionStyle: string[]; socialBehavior: string[];
  boundaries: string[]; contradictions: string[]; relationshipContext: string[]; sourceRefs: string[];
  source: string; reviewStatus: NpcProfileReviewStatus; confidence: number; notes?: string;
}
export interface NpcProfileSnapshot { version: 1; profiles: NpcIdentityProfile[]; }
const list = (v: unknown, max = 40): string[] => Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string').map(x => x.trim()).filter(Boolean).map(x => x.slice(0, 500)))].slice(0, max) : [];
const clone = (p: NpcIdentityProfile): NpcIdentityProfile => ({ ...p, aliases:[...p.aliases], personality:[...p.personality], traits:[...p.traits], values:[...p.values], motivations:[...p.motivations], fears:[...p.fears], habits:[...p.habits], emotionalTriggers:[...p.emotionalTriggers], decisionStyle:[...p.decisionStyle], socialBehavior:[...p.socialBehavior], boundaries:[...p.boundaries], contradictions:[...p.contradictions], relationshipContext:[...p.relationshipContext], sourceRefs:[...p.sourceRefs] });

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
  upsert(input: NpcIdentityProfile): NpcIdentityProfile {
    if (!input.characterId?.trim() || !input.displayName?.trim() || !input.source?.trim()) throw new Error('NPC profiles require characterId, displayName, and source provenance.');
    if (!Number.isFinite(input.confidence) || input.confidence < 0 || input.confidence > 1) throw new Error('NPC profile confidence must be between zero and one.');
    const profile: NpcIdentityProfile = { ...input, characterId:input.characterId.trim(), displayName:input.displayName.trim().slice(0,160), aliases:list(input.aliases,30), personality:list(input.personality), traits:list(input.traits), values:list(input.values), motivations:list(input.motivations), fears:list(input.fears), habits:list(input.habits), emotionalTriggers:list(input.emotionalTriggers), decisionStyle:list(input.decisionStyle), socialBehavior:list(input.socialBehavior), boundaries:list(input.boundaries), contradictions:list(input.contradictions), relationshipContext:list(input.relationshipContext), sourceRefs:list(input.sourceRefs,100), source:input.source.slice(0,1000), notes:input.notes?.slice(0,2000) };
    this.profiles.set(profile.characterId, profile); return clone(profile);
  }
  get(characterId: string): NpcIdentityProfile | undefined { const p=this.profiles.get(characterId); return p ? clone(p) : undefined; }
  list(options: { reviewStatus?: NpcProfileReviewStatus } = {}): NpcIdentityProfile[] { return [...this.profiles.values()].filter(p => !options.reviewStatus || p.reviewStatus===options.reviewStatus).map(clone); }
  remove(characterId: string): boolean { return this.profiles.delete(characterId); }
  renderForCharacter(characterId: string): string {
    const p=this.profiles.get(characterId);
    if (!p || p.reviewStatus !== 'accepted') return `NPC IDENTITY (${characterId}): No accepted structured profile is available. Do not invent a fixed personality, biography, relationships, or private motivations; use only current-scene evidence and explicitly retrieved canon.`;
    const sections: Array<[string,string[]]> = [['PERSONALITY',p.personality],['TRAITS',p.traits],['VALUES',p.values],['MOTIVATIONS',p.motivations],['FEARS',p.fears],['HABITS',p.habits],['EMOTIONAL TRIGGERS',p.emotionalTriggers],['DECISION STYLE',p.decisionStyle],['SOCIAL BEHAVIOR',p.socialBehavior],['BOUNDARIES',p.boundaries],['CONTRADICTIONS / NUANCE',p.contradictions],['RELATIONSHIP CONTEXT',p.relationshipContext]];
    const lines = [`NPC IDENTITY PROFILE: ${p.displayName} (${p.characterId})`, ...(p.role ? [`ROLE: ${p.role}`] : [])];
    for (const [label,values] of sections) if(values.length) lines.push(`${label}: ${values.join('; ')}`);
    lines.push(`PROVENANCE: ${p.source}; refs=${p.sourceRefs.join(', ') || 'not supplied'}; confidence=${p.confidence}`);
    lines.push('INTERPRETATION: Treat these as stable tendencies, not deterministic scripts. Let the NPC reason independently; current events, mood, uncertainty, and relationship history may change the response. Do not flatten this character into a generic agreeable assistant.');
    return lines.join('\n');
  }
  toJSON(): NpcProfileSnapshot { return { version:1, profiles:this.list() }; }
  static fromJSON(snapshot: NpcProfileSnapshot): NpcProfileRegistry { if(snapshot.version!==1) throw new Error(`Unsupported NPC profile snapshot version: ${snapshot.version}`); const r=new NpcProfileRegistry(); for(const p of snapshot.profiles) r.upsert(p); return r; }
}
