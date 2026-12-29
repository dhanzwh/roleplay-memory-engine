const test = require('node:test');
const assert = require('node:assert/strict');
const { RoleplayMemoryEngine } = require('../dist/roleplayMemoryEngine.js');

test('large synthetic context assembly remains deterministic and respects its shared token budget', () => {
  const engine = new RoleplayMemoryEngine();
  const baseTime = Date.parse('2026-01-01T00:00:00.000Z');

  for (let i = 0; i < 160; i++) {
    engine.ingest({
      id: `context-scale-source-${i}`,
      sourceType: 'immutable-lorebook',
      kind: 'canon',
      reviewStatus: i === 159 ? 'candidate' : 'accepted',
      createdAt: baseTime + i,
      storyTime: baseTime + i,
      segmentRecords: false,
      text: `Campaign archive record ${i}: Kael verified the ledger entry ${i} and recorded its witness, inventory, and expedition status. ${i % 20 === 0 ? 'The Dawnbreaker expedition was recorded in this source.' : 'Routine archive maintenance was recorded in this source.'}`,
    });
  }

  for (let entityIndex = 0; entityIndex < 12; entityIndex++) {
    const subjectId = `project:context-scale-${entityIndex}`;
    engine.worldState.registerEntity({
      id: subjectId,
      kind: 'project',
      name: `Archive project ${entityIndex}`,
      source: 'synthetic test fixture',
      reviewStatus: 'accepted',
    });
    for (let factIndex = 0; factIndex < 3; factIndex++) {
      engine.worldState.addFact({
        id: `fact:context-scale-${entityIndex}-${factIndex}`,
        subjectId,
        predicate: `MILESTONE_${factIndex}`,
        object: `verified milestone ${factIndex}`,
        kind: 'project',
        validFrom: baseTime + factIndex,
        source: 'synthetic test fixture',
        assertion: 'canon',
      });
    }
  }

  const options = {
    maxItems: 12,
    maxEpisodes: 0,
    includeEpisodes: false,
    includeTimelineContext: false,
    tokenBudget: 2400,
    session: false,
  };
  const first = engine.buildContext('Dawnbreaker', options);
  const second = engine.buildContext('Dawnbreaker', options);

  const directHits = engine.search('Dawnbreaker', { session: false, limit: 20 });
  assert.ok(directHits.length > 0, `expected synthetic rare-term hits, got ${directHits.length} from ${engine.list().length} records; context candidates=${first.candidatesConsidered}`);
  assert.ok(first.items.length > 0);
  assert.ok(first.items.length <= options.maxItems);
  assert.ok(first.tokensUsed <= options.tokenBudget);
  assert.deepEqual(first.items.map(item => item.id), second.items.map(item => item.id));
  assert.equal(first.items.some(item => item.id.includes('source-159')), false);
  assert.match(first.worldEvolutionBlock, /Archive project/);
  assert.match(first.worldEvolutionBlock, /CURRENT MILESTONE_0: verified milestone 0/);
});
