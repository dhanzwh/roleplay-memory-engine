const test = require('node:test');
const assert = require('node:assert/strict');

const {
  resolveStoryTimeText,
  resolveStoryTimeOffsets,
  createStoryTimeRange,
} = require('../dist/relativeStoryTime.js');
const { RoleplayMemoryEngine } = require('../dist/roleplayMemoryEngine.js');

const scene = {
  date: '2025-01-14',
  timeZone: 'Asia/Jakarta',
  sceneId: 'tuesday-penthouse-scene',
};

function referenceFor(text) {
  const result = resolveStoryTimeText(text, scene);
  assert.equal(result.references.length, 1, JSON.stringify(result));
  return result.references[0];
}

test('English and Indonesian relative-day phrases resolve against the active scene', () => {
  assert.equal(referenceFor('yesterday').targetDate, '2025-01-13');
  assert.equal(referenceFor('day before yesterday').targetDate, '2025-01-12');
  assert.equal(referenceFor('tomorrow').targetDate, '2025-01-15');
  assert.equal(referenceFor('day after tomorrow').targetDate, '2025-01-16');
  assert.equal(referenceFor('next day after tomorrow').targetDate, '2025-01-17');
  assert.equal(referenceFor('kemarin lusa').targetDate, '2025-01-12');
  assert.equal(referenceFor('lusa').targetDate, '2025-01-16');
  assert.equal(referenceFor('besok').targetDate, '2025-01-15');
});

test('explicit weekday and day labels resolve against the active scene month', () => {
  const result = resolveStoryTimeText('We stayed at the Marriott on Sunday 12th.', scene);
  assert.equal(result.references.length, 1, JSON.stringify(result));
  assert.equal(result.references[0].targetDate, '2025-01-12');
  assert.equal(result.references[0].source, 'calendar');
});

test('relative offsets cross month and year boundaries correctly', () => {
  const result = resolveStoryTimeText('day before yesterday', {
    date: '2025-01-01',
    timeZone: 'Asia/Jakarta',
  });
  assert.equal(result.references[0].targetDate, '2024-12-30');
});

test('unanchored relative phrases are not guessed from the computer clock', () => {
  const result = resolveStoryTimeText('yesterday and tomorrow');
  assert.equal(result.references.length, 0);
  assert.equal(result.unresolved.length, 2);
  assert.ok(result.unresolved.every(item => item.reason === 'missing-active-scene-date'));
});

test('day windows use local midnight boundaries in the supplied timezone', () => {
  const range = createStoryTimeRange('2025-01-12', 'Asia/Jakarta');
  assert.equal(range.date, '2025-01-12');
  assert.equal(new Date(range.startInclusive).toISOString(), '2025-01-11T17:00:00.000Z');
  assert.equal(new Date(range.endExclusive).toISOString(), '2025-01-12T17:00:00.000Z');
});

test('the default timeline window maps six useful offsets to exact fictional dates', () => {
  const result = resolveStoryTimeOffsets([-2, -1, 0, 1, 2, 3], scene);
  assert.deepEqual(result.references.map(item => item.targetDate), [
    '2025-01-12',
    '2025-01-13',
    '2025-01-14',
    '2025-01-15',
    '2025-01-16',
    '2025-01-17',
  ]);
});

test('Nadia can recall a shared Sunday Marriott event from Tuesday without a numeric event timestamp', () => {
  const engine = new RoleplayMemoryEngine();
  engine.recordEpisode({
    id: 'marriott-medan-sunday-visit',
    kind: 'visit',
    title: 'Shared stay at Marriott Hotel Medan',
    placeName: 'Marriott Hotel Medan',
    participants: ['dhanu', 'nadia'],
    timeLabel: 'Sunday 12th',
    status: 'completed',
    reviewStatus: 'accepted',
    access: {
      visibility: 'private',
      witnessedBy: ['dhanu', 'nadia'],
    },
    confidence: 1,
    tags: ['hotel', 'Medan', 'shared trip'],
    sourceMemoryIds: [],
    sourceRefs: ['synthetic-test:marriott-medan-sunday'],
    createdAt: 1,
  });

  const context = engine.buildContext('Bunda, masih ingat perjalanan kita?', {
    storyTimeAnchor: scene,
    perspectiveCharacterIds: ['nadia'],
    strictKnowledge: true,
    maxEpisodes: 6,
  });

  assert.equal(context.episodeItems.length, 1, context.memoryBlock);
  assert.equal(context.episodeItems[0].id, 'marriott-medan-sunday-visit');
  assert.match(context.episodeItems[0].rendered, /day before yesterday \/ kemarin lusa/);
  assert.match(context.episodeItems[0].rendered, /2025-01-12/);
  assert.match(context.timelineDirective, /Active scene date: 2025-01-14/);
  assert.ok(context.retrievalDiagnostics.timelineEpisodeHits >= 1);
});

test('strict knowledge filtering still blocks a character who did not witness or receive the event', () => {
  const engine = new RoleplayMemoryEngine();
  engine.recordEpisode({
    id: 'private-trip',
    kind: 'visit',
    title: 'Private trip',
    timeLabel: 'Sunday 12th',
    participants: ['dhanu'],
    status: 'completed',
    reviewStatus: 'accepted',
    access: {
      visibility: 'private',
      witnessedBy: ['dhanu'],
    },
    confidence: 1,
    tags: [],
    sourceMemoryIds: [],
    sourceRefs: ['synthetic-test:private'],
    createdAt: 1,
  });

  const context = engine.buildContext('What happened the day before yesterday?', {
    storyTimeAnchor: scene,
    perspectiveCharacterIds: ['nadia'],
    strictKnowledge: true,
  });
  assert.equal(context.episodeItems.length, 0);
});

test('a missing active scene date produces a warning instead of using real-world time', () => {
  const engine = new RoleplayMemoryEngine();
  const context = engine.buildContext('What happened yesterday?', {
    storyTimeAnchor: { timeZone: 'Asia/Jakarta' },
    perspectiveCharacterIds: ['nadia'],
    strictKnowledge: true,
  });
  assert.ok(context.warnings.some(warning => /not anchored/.test(warning)));
  assert.equal(context.episodeItems.length, 0);
});
