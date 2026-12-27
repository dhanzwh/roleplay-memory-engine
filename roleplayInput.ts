/**
 * roleplayInput.ts
 * ---------------------------------------------------------------------------
 * Deterministic parser for mixed-format roleplay turns.
 *
 * It separates player action markup (*...*), quoted dialogue, and unmarked
 * narration without rewriting the original message. The original query must
 * still be sent to the roleplay model verbatim; these views are retrieval-only.
 */

export type RoleplaySegmentKind = 'action' | 'dialogue' | 'narration';

export interface RoleplaySegment {
  kind: RoleplaySegmentKind;
  text: string;
  start: number;
  end: number;
}

export interface RoleplayQueryView {
  name: RoleplaySegmentKind;
  query: string;
  weight: number;
}

export interface RoleplayInputAnalysis {
  /** Exact original input, retained for auditing and round-trip safety. */
  original: string;
  segments: RoleplaySegment[];
  actionText: string;
  dialogueText: string;
  narrationText: string;
  queryViews: RoleplayQueryView[];
  hasAction: boolean;
  hasDialogue: boolean;
  hasNarration: boolean;
  dialogueIsQuestion: boolean;
}

const MARKUP = /(?<!\*)\*([^*\n]+)\*(?!\*)|“([^”]+)”|«([^»]+)»|"([^"\n]+)"/g;

/** Split only explicit roleplay conventions; plain prose remains narration. */
export function parseRoleplayInput(input: string): RoleplayInputAnalysis {
  const original = String(input ?? '');
  const segments: RoleplaySegment[] = [];
  let cursor = 0;
  MARKUP.lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = MARKUP.exec(original)) !== null) {
    if (match.index > cursor) {
      const text = original.slice(cursor, match.index);
      if (text.trim()) segments.push({ kind: 'narration', text: text.trim(), start: cursor, end: match.index });
    }
    const raw = match[0];
    const isAction = raw.startsWith('*');
    const content = (match[1] ?? match[2] ?? match[3] ?? match[4] ?? '').trim();
    if (content) {
      segments.push({
        kind: isAction ? 'action' : 'dialogue',
        text: content,
        start: match.index,
        end: match.index + raw.length,
      });
    }
    cursor = match.index + raw.length;
  }
  if (cursor < original.length) {
    const text = original.slice(cursor);
    if (text.trim()) segments.push({ kind: 'narration', text: text.trim(), start: cursor, end: original.length });
  }

  const collect = (kind: RoleplaySegmentKind) => segments.filter(s => s.kind === kind).map(s => s.text).join('\n');
  const actionText = collect('action');
  const dialogueText = collect('dialogue');
  const narrationText = collect('narration');
  const queryViews: RoleplayQueryView[] = [];
  if (actionText) queryViews.push({ name: 'action', query: actionText, weight: 0.95 });
  if (dialogueText) queryViews.push({ name: 'dialogue', query: dialogueText, weight: 0.95 });
  if (narrationText) queryViews.push({ name: 'narration', query: narrationText, weight: 0.7 });

  return {
    original,
    segments,
    actionText,
    dialogueText,
    narrationText,
    queryViews,
    hasAction: !!actionText,
    hasDialogue: !!dialogueText,
    hasNarration: !!narrationText,
    dialogueIsQuestion: !!dialogueText && /[?？]/.test(dialogueText),
  };
}
