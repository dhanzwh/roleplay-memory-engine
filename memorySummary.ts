import type { MemoryEvidenceClass, MemoryReviewStatus } from './memoryIntelligence';

export type MemorySummaryCategory =
  | 'characters' | 'relationships' | 'events' | 'locations' | 'objects'
  | 'decisions' | 'promises' | 'emotional-dynamics' | 'unresolved' | 'other';

export interface MemorySummaryItem {
  text: string;
  sourceRefs: string[];
  evidenceClass: MemoryEvidenceClass;
  reviewStatus: MemoryReviewStatus;
}

export interface MemorySummarySection {
  category: MemorySummaryCategory;
  title: string;
  items: MemorySummaryItem[];
}

export interface StructuredMemorySummary {
  schemaVersion: 1;
  title: string;
  storyTimeLabel?: string;
  sections: MemorySummarySection[];
}

const CATEGORY_TITLES: Record<MemorySummaryCategory, string> = {
  characters: 'Characters & identity',
  relationships: 'Relationships',
  events: 'Events & actions',
  locations: 'Locations & setting',
  objects: 'Important objects',
  decisions: 'Decisions & current state',
  promises: 'Promises & commitments',
  'emotional-dynamics': 'Emotional dynamics',
  unresolved: 'Unresolved / needs confirmation',
  other: 'Other relevant details',
};

const CATEGORIES = new Set<MemorySummaryCategory>(Object.keys(CATEGORY_TITLES) as MemorySummaryCategory[]);
const EVIDENCE = new Set<MemoryEvidenceClass>(['canon', 'player-action', 'dialogue', 'narration', 'reported', 'derived', 'manual']);
const REVIEW = new Set<MemoryReviewStatus>(['candidate', 'accepted', 'disputed', 'rejected', 'archived']);

function cleanText(value: unknown, max = 4000): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

/** Normalize model-produced JSON into a bounded, provenance-bearing review document. */
export function normalizeStructuredMemorySummary(value: unknown, sourceRef: string): StructuredMemorySummary {
  const root = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  const rawSections = Array.isArray(root.sections) ? root.sections.slice(0, 12) : [];
  const sections: MemorySummarySection[] = [];
  for (const raw of rawSections) {
    if (!raw || typeof raw !== 'object') continue;
    const section = raw as Record<string, unknown>;
    const category = CATEGORIES.has(section.category as MemorySummaryCategory) ? section.category as MemorySummaryCategory : 'other';
    const rawItems = Array.isArray(section.items) ? section.items.slice(0, 40) : [];
    const items: MemorySummaryItem[] = [];
    for (const rawItem of rawItems) {
      const item = typeof rawItem === 'string' ? { text: rawItem } : (rawItem && typeof rawItem === 'object' ? rawItem as Record<string, unknown> : {});
      const text = cleanText(item.text);
      if (!text) continue;
      const refs = Array.isArray(item.sourceRefs) ? item.sourceRefs.filter((ref): ref is string => typeof ref === 'string' && !!ref.trim()).slice(0, 12) : [];
      const evidenceClass = EVIDENCE.has(item.evidenceClass as MemoryEvidenceClass) ? item.evidenceClass as MemoryEvidenceClass : 'derived';
      const reviewStatus = REVIEW.has(item.reviewStatus as MemoryReviewStatus) ? item.reviewStatus as MemoryReviewStatus : 'candidate';
      items.push({ text, sourceRefs: [...new Set(refs.length ? refs : [sourceRef])], evidenceClass, reviewStatus });
    }
    if (items.length) sections.push({ category, title: cleanText(section.title, 100) || CATEGORY_TITLES[category], items });
  }
  if (!sections.length) {
    const fallback = cleanText(root.text || root.summary, 12000);
    if (fallback) sections.push({ category: 'other', title: CATEGORY_TITLES.other, items: [{ text: fallback, sourceRefs: [sourceRef], evidenceClass: 'derived', reviewStatus: 'candidate' }] });
  }
  return {
    schemaVersion: 1,
    title: cleanText(root.title, 160) || 'Story memory summary',
    storyTimeLabel: cleanText(root.storyTimeLabel, 120) || undefined,
    sections,
  };
}

/** Accepts fenced or plain JSON; malformed model output is retained as a candidate note. */
export function parseStructuredMemorySummary(raw: string, sourceRef: string): StructuredMemorySummary {
  const text = raw.trim().replace(/^\`\`\`(?:json)?\s*/i, '').replace(/\s*\`\`\`$/, '');
  try {
    const normalized = normalizeStructuredMemorySummary(JSON.parse(text), sourceRef);
    return normalized.sections.length ? normalized : normalizeStructuredMemorySummary({ text: raw }, sourceRef);
  } catch {
    return normalizeStructuredMemorySummary({ text: raw }, sourceRef);
  }
}

/** Renders grouped Markdown while keeping review state, evidence type, and source refs visible. */
export function renderStructuredMemorySummaryMarkdown(summary: StructuredMemorySummary): string {
  const lines = [`## ${summary.title}`];
  if (summary.storyTimeLabel) lines.push(`_Story time: ${summary.storyTimeLabel}_`);
  for (const section of summary.sections) {
    lines.push('', `### ${section.title}`);
    for (const item of section.items) {
      lines.push(`- ${item.text}`, `  - _${item.reviewStatus} · ${item.evidenceClass} · source: ${item.sourceRefs.join(', ')}_`);
    }
  }
  return lines.join('\n').trim();
}

export function groupMemoryRecordsByKind<T extends { kind: string; reviewStatus: string; text: string; sourceId: string }>(records: T[]): Array<{ kind: string; reviewStatus: string; items: T[] }> {
  const groups = new Map<string, { kind: string; reviewStatus: string; items: T[] }>();
  for (const record of records) {
    const key = `${record.kind}\u0000${record.reviewStatus}`;
    const group = groups.get(key) ?? { kind: record.kind, reviewStatus: record.reviewStatus, items: [] };
    group.items.push(record);
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) => a.kind.localeCompare(b.kind) || a.reviewStatus.localeCompare(b.reviewStatus));
}
