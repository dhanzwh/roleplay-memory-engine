/**
 * v4.9 Campaign mode recognition and presentation contracts.
 *
 * This module identifies an explicitly requested roleplay genre/purpose and
 * renders a small format contract for the generation host. It does not
 * implement game rules, adjudicate actions, or infer a mode from incidental
 * in-world vocabulary.
 */

export type RoleplayGenre =
  | 'modern'
  | 'fantasy'
  | 'science-fiction'
  | 'historical'
  | 'mystery'
  | 'horror'
  | 'post-apocalyptic'
  | 'superhero'
  | 'slice-of-life'
  | 'romance'
  | 'custom';

export type RoleplayPurpose =
  | 'tabletop-rpg'
  | 'simulation'
  | 'investigation'
  | 'interactive-fiction'
  | 'sandbox';

export type RoleplayModeSource = 'explicit-user-request' | 'host-configuration';

export interface RoleplayModeProfile {
  /** Campaign-wide genre. It is not a restriction on other topics or systems. */
  genre: RoleplayGenre;
  /** Primary play purpose, distinct from the setting genre. */
  purpose: RoleplayPurpose;
  /** Stable presentation contract selected for generation. */
  formatId: string;
  /** Optional named ruleset. Never guess an edition from "D&D" alone. */
  ruleset?: string;
  /** Optional human-readable campaign label supplied by the host. */
  campaignLabel?: string;
  /** Confidence in the explicit mode selection, from 0 to 1. */
  confidence: number;
  /** Provenance for the active mode selection. */
  source: RoleplayModeSource;
  /** Recording time only. This is never fictional story time. */
  updatedAt: number;
}

export interface RoleplayModeDetectionInput {
  /** Latest user turn. Only explicit mode requests may switch an active campaign. */
  text: string;
  /** Optional system prompt/lorebook summary used only to bootstrap an unset session. */
  campaignContext?: string;
  /** Host-provided recording clock. It is not used as fictional story time. */
  recordedAt?: number;
}

export interface RoleplayModeResolution {
  changed: boolean;
  detected: boolean;
  profile: RoleplayModeProfile | null;
  promptBlock: string;
  reason: string;
}

const MODE_INTENT = /\b(?:start|begin|switch|change|return|go back|back to|resume|play|run|do|want|wanna|let'?s|make|create|mulai|ingin|mau|pengen|buat|bikin|ganti|pindah|balik|kembali|ubah)\b.{0,90}\b(?:role.?play|campaign|rpg|d\s*&\s*d|dungeons?\s*&?\s*dragons?|modern|fantasy|sci.?fi|science fiction|historical|mystery|horror|post.?apocalyptic|superhero|slice.?of.?life|romance|ceo|business simulation|corporate simulation)\b/i;

const ROLEPLAY_WITH_SETTING = /\b(?:role.?play|campaign|rpg)\b.{0,80}\b(?:as|in|with|back|for|set in)\b/i;
const DND_REQUEST = /\b(?:d\s*&\s*d|dungeons?\s*(?:&|and)\s*dragons?)\b.{0,80}\b(?:role.?play|tabletop rpg|ttrpg|rpg|dungeon master|game master)\b|\b(?:role.?play|tabletop rpg|ttrpg|rpg)\b.{0,80}\b(?:d\s*&\s*d|dungeons?\s*(?:&|and)\s*dragons?)\b/i;

function hasExplicitModeIntent(text: string): boolean {
  const normalized = text.trim();
  if (!normalized) return false;
  return MODE_INTENT.test(normalized) || ROLEPLAY_WITH_SETTING.test(normalized) || DND_REQUEST.test(normalized);
}

function deriveProfile(text: string, source: RoleplayModeSource, recordedAt: number): RoleplayModeProfile | null {
  const value = text.toLowerCase();

  const dnd = /\b(?:d\s*&\s*d|dungeons?\s*(?:&|and)\s*dragons?|dnd|5e|2024 rules)\b/i.test(value);
  const tabletop = dnd || /\b(?:tabletop rpg|ttrpg|pathfinder|call of cthulhu|dungeon master|game master|initiative order|character sheet)\b/i.test(value);
  const modern = /\b(?:modern|contemporary|real.?world|ceo|corporate|business simulation|company simulation|office role.?play|modern indonesia|business role.?play)\b/i.test(value);
  const scienceFiction = /\b(?:sci.?fi|science fiction|space opera|starship|spaceship|cyberpunk|interstellar|galactic)\b/i.test(value);
  const historical = /\b(?:historical|medieval history|ancient rome|ancient greece|samurai era|wwi|wwii|world war)\b/i.test(value);
  const mystery = /\b(?:mystery|detective|investigation|whodunit|crime investigation)\b/i.test(value);
  const horror = /\b(?:horror|survival horror|supernatural horror)\b/i.test(value);
  const postApocalyptic = /\b(?:post.?apocalyptic|post.?apocalypse|wasteland|after the collapse)\b/i.test(value);
  const superhero = /\b(?:superhero|super.?hero|supervillain)\b/i.test(value);
  const sliceOfLife = /\b(?:slice of life|everyday life|daily life)\b/i.test(value);
  const romance = /\b(?:romance|romantic role.?play|relationship role.?play)\b/i.test(value);

  let genre: RoleplayGenre = 'custom';
  let purpose: RoleplayPurpose = 'interactive-fiction';
  let formatId = 'narrative-fiction';
  let ruleset: string | undefined;

  if (tabletop) {
    genre = dnd || /\b(?:fantasy|wizard|mage|elf|dragon|kingdom|dungeon|magic)\b/i.test(value) ? 'fantasy' : 'custom';
    purpose = 'tabletop-rpg';
    formatId = dnd ? 'dnd-tabletop' : 'tabletop-rpg';
    if (/\b5e\b|\b2024 rules\b/i.test(value)) ruleset = /\b2024 rules\b/i.test(value) ? 'D&D 5e (2024 rules)' : 'D&D 5e';
    else if (dnd) ruleset = 'D&D-compatible; edition unspecified';
  } else if (modern) {
    genre = 'modern';
    purpose = /\b(?:simulation|simulator|manage|management|business|corporate|ceo)\b/i.test(value) ? 'simulation' : 'interactive-fiction';
    formatId = purpose === 'simulation' ? 'modern-simulation' : 'modern-narrative';
  } else if (scienceFiction) {
    genre = 'science-fiction';
    purpose = /\b(?:simulation|simulator|management|manage)\b/i.test(value) ? 'simulation' : 'interactive-fiction';
    formatId = 'science-fiction-narrative';
  } else if (historical) {
    genre = 'historical';
    purpose = 'interactive-fiction';
    formatId = 'historical-narrative';
  } else if (mystery) {
    genre = 'mystery';
    purpose = 'investigation';
    formatId = 'mystery-investigation';
  } else if (horror) {
    genre = 'horror';
    purpose = 'interactive-fiction';
    formatId = 'horror-narrative';
  } else if (postApocalyptic) {
    genre = 'post-apocalyptic';
    purpose = 'interactive-fiction';
    formatId = 'post-apocalyptic-narrative';
  } else if (superhero) {
    genre = 'superhero';
    purpose = 'interactive-fiction';
    formatId = 'superhero-narrative';
  } else if (sliceOfLife) {
    genre = 'slice-of-life';
    purpose = 'interactive-fiction';
    formatId = 'slice-of-life-narrative';
  } else if (romance) {
    genre = 'romance';
    purpose = 'interactive-fiction';
    formatId = 'romance-narrative';
  } else if (/\b(?:fantasy|magical|magic kingdom|high fantasy)\b/i.test(value)) {
    genre = 'fantasy';
    purpose = /\b(?:rpg|quest|dungeon|game)\b/i.test(value) ? 'tabletop-rpg' : 'interactive-fiction';
    formatId = purpose === 'tabletop-rpg' ? 'fantasy-rpg' : 'fantasy-narrative';
  }

  return {
    genre,
    purpose,
    formatId,
    ...(ruleset ? { ruleset } : {}),
    confidence: 0.96,
    source,
    updatedAt: recordedAt,
  };
}

/** Builds a prompt contract without replacing the campaign's own lore or system prompt. */
export function renderRoleplayModePrompt(profile: RoleplayModeProfile | null): string {
  if (!profile) return '';

  const common = [
    'The campaign profile is authoritative for genre and purpose, but it does not restrict the world from containing other compatible elements.',
    'Preserve the host system prompt, campaign lore, established canon, user-defined formatting, character agency, and the active scene.',
    'Do not import formatting conventions, mechanics, terminology, or assumptions from a different campaign mode.',
    'Do not invent a rule outcome, completed action, resource change, or player decision that the source has not established.',
  ];

  let format: string[];
  switch (profile.formatId) {
    case 'dnd-tabletop':
    case 'tabletop-rpg':
    case 'fantasy-rpg':
      format = [
        'PRESENTATION: Run this as an interactive tabletop RPG. Act as the GM/narrator, present the current scene, portray NPCs, and make meaningful choices or actionable options clear when appropriate.',
        'STRUCTURE: Use readable scene narration and dialogue. Show compact character-sheet, party, inventory, quest, encounter, or rules summaries only when relevant; do not turn every reply into a status screen.',
        'PLAYER AGENCY: Never choose the player character\'s actions, dialogue, thoughts, or decisions. Distinguish an attempted action from a resolved result.',
        'MECHANICS: Follow the campaign\'s explicitly selected ruleset. Do not assume a D&D edition when unspecified. Do not fabricate dice rolls, modifiers, damage, spell costs, or success/failure results; resolve only when the rules and source establish the outcome.',
        'CONTINUITY: Preserve character abilities, equipment, inventory, resources, conditions, quest progress, NPC knowledge, locations, and encounter state once they are established.',
      ];
      break;
    case 'modern-simulation':
      format = [
        'PRESENTATION: Use immersive modern-world simulation roleplay with natural prose, believable dialogue, and grounded scene progression.',
        'STRUCTURE: Prefer scene narration, character dialogue, realistic operational details, and consequences. Use business, project, finance, staffing, or logistics summaries only when relevant to the current scene.',
        'NO RPG LEAKAGE: Do not introduce dice, character levels, HP/mana bars, fantasy inventories, quest logs, or tabletop encounter formatting unless the user explicitly establishes such a system.',
        'CONTINUITY: Preserve realistic time, location, travel, ownership, staffing, finances, organizations, project phases, and cause-and-effect relationships.',
        'PLAYER AGENCY: Do not decide the user character\'s unspoken thoughts, dialogue, or next actions.',
      ];
      break;
    case 'mystery-investigation':
      format = [
        'PRESENTATION: Run an interactive investigation. Keep observations, physical evidence, testimony, rumors, hypotheses, and verified conclusions distinct.',
        'STRUCTURE: Present clues and scene details naturally. Use concise case notes only when they improve clarity; do not reveal a solution the player has not discovered.',
        'KNOWLEDGE: Characters may use only evidence they have personally observed, received, or reasonably inferred under the campaign rules.',
        'PLAYER AGENCY: Do not solve the case, decide the player\'s deductions, or advance an investigation off-screen without established events.',
      ];
      break;
    default:
      format = [
        'PRESENTATION: Use an immersive interactive-fiction format appropriate to the selected genre and purpose.',
        'STRUCTURE: Preserve the campaign\'s established narration, dialogue, scene-header, and summary conventions. Avoid unrelated genre-specific status screens or mechanics.',
        'PLAYER AGENCY: Do not decide the player character\'s unspoken thoughts, dialogue, or next actions.',
      ];
  }

  const rulesetLine = profile.ruleset ? 'RULESET: ' + profile.ruleset + '.' : '';
  return [
    '[ACTIVE ROLEPLAY MODE]',
    'Genre: ' + profile.genre + '.',
    'Purpose: ' + profile.purpose + '.',
    'Presentation profile: ' + profile.formatId + '.',
    rulesetLine,
    ...common,
    ...format,
  ].filter(Boolean).join('\n');
}

/** Resolves explicit user requests; incidental words in an ongoing scene never switch its campaign. */
export function resolveRoleplayMode(
  currentProfile: RoleplayModeProfile | null,
  input: RoleplayModeDetectionInput,
): RoleplayModeResolution {
  const text = input.text ?? '';
  const context = input.campaignContext ?? '';
  const explicit = hasExplicitModeIntent(text);
  const bootstrapText = (text + '\n' + context).slice(0, 12000);
  const candidate = explicit
    ? deriveProfile(text, 'explicit-user-request', input.recordedAt ?? Date.now())
    : !currentProfile
      ? deriveProfile(bootstrapText, 'host-configuration', input.recordedAt ?? Date.now())
      : null;

  // A campaign context may bootstrap a new session only when it identifies a roleplay format clearly.
  const contextHasRoleplaySignal = /\b(?:role.?play|interactive fiction|campaign|berperan sebagai|main peran)\b/i.test(bootstrapText);
  const contextHasConflictingModes = !explicit
    && /\b(?:d\s*&\s*d|dungeons?\s*(?:&|and)\s*dragons?|tabletop rpg|ttrpg)\b/i.test(bootstrapText)
    && /\b(?:modern|contemporary|ceo|corporate|business simulation|company simulation)\b/i.test(bootstrapText);
  const acceptedCandidate = candidate && !contextHasConflictingModes && (explicit || contextHasRoleplaySignal) ? candidate : null;

  if (!acceptedCandidate) {
    return {
      changed: false,
      detected: false,
      profile: currentProfile,
      promptBlock: renderRoleplayModePrompt(currentProfile),
      reason: currentProfile ? 'No explicit campaign-mode change; the active session profile was preserved.' : 'No sufficiently explicit genre/purpose signal was found.',
    };
  }

  const sameMode = currentProfile
    && currentProfile.genre === acceptedCandidate.genre
    && currentProfile.purpose === acceptedCandidate.purpose
    && currentProfile.formatId === acceptedCandidate.formatId
    && currentProfile.ruleset === acceptedCandidate.ruleset;

  if (sameMode) {
    return {
      changed: false,
      detected: true,
      profile: currentProfile,
      promptBlock: renderRoleplayModePrompt(currentProfile),
      reason: 'The request matches the active campaign mode; no reset was needed.',
    };
  }

  return {
    changed: true,
    detected: true,
    profile: acceptedCandidate,
    promptBlock: renderRoleplayModePrompt(acceptedCandidate),
    reason: explicit ? 'An explicit user request selected a new campaign mode.' : 'A new session was bootstrapped from its roleplay configuration.',
  };
}

/** Validates host-selected modes before they become persistent session configuration. */
export function validateRoleplayModeProfile(value: unknown): RoleplayModeProfile {
  if (!value || typeof value !== 'object') throw new Error('A roleplay mode profile object is required.');
  const profile = value as Partial<RoleplayModeProfile>;
  const genres: RoleplayGenre[] = ['modern','fantasy','science-fiction','historical','mystery','horror','post-apocalyptic','superhero','slice-of-life','romance','custom'];
  const purposes: RoleplayPurpose[] = ['tabletop-rpg','simulation','investigation','interactive-fiction','sandbox'];
  if (!genres.includes(profile.genre as RoleplayGenre)) throw new Error('Unsupported roleplay genre.');
  if (!purposes.includes(profile.purpose as RoleplayPurpose)) throw new Error('Unsupported roleplay purpose.');
  if (typeof profile.formatId !== 'string' || !/^[a-z0-9][a-z0-9-]{1,63}$/.test(profile.formatId)) throw new Error('A valid formatId is required.');
  if (profile.ruleset !== undefined && (typeof profile.ruleset !== 'string' || profile.ruleset.length > 120)) throw new Error('ruleset must be a string of at most 120 characters.');
  if (profile.campaignLabel !== undefined && (typeof profile.campaignLabel !== 'string' || profile.campaignLabel.length > 120)) throw new Error('campaignLabel must be a string of at most 120 characters.');
  return {
    genre: profile.genre as RoleplayGenre,
    purpose: profile.purpose as RoleplayPurpose,
    formatId: profile.formatId,
    ...(profile.ruleset ? { ruleset: profile.ruleset } : {}),
    ...(profile.campaignLabel ? { campaignLabel: profile.campaignLabel } : {}),
    confidence: typeof profile.confidence === 'number' && Number.isFinite(profile.confidence) ? Math.max(0, Math.min(1, profile.confidence)) : 1,
    source: profile.source === 'explicit-user-request' ? 'explicit-user-request' : 'host-configuration',
    updatedAt: typeof profile.updatedAt === 'number' && Number.isFinite(profile.updatedAt) ? profile.updatedAt : Date.now(),
  };
}
