const test = require('node:test');
const assert = require('node:assert/strict');
const { RoleplayMemoryEngine } = require('../dist/roleplayMemoryEngine.js');

test('geographic iteration visits IDs without exposing mutable registry records', () => {
  const engine = new RoleplayMemoryEngine();
  const visited = [];
  engine.geography.forEachLocation(locationId => visited.push(locationId));
  assert.ok(visited.length > 0);
  const original = engine.geography.getLocation(visited[0]);
  original.canonicalName = 'mutated by caller';
  original.aliases.push({ value: 'unsafe alias', kind: 'nickname', source: 'test' });
  assert.notEqual(engine.geography.getLocation(visited[0]).canonicalName, 'mutated by caller');
  assert.equal(engine.geography.getLocation(visited[0]).aliases.some(alias => alias.value === 'unsafe alias'), false);
});

test('world-place synchronization registers new locations once and preserves existing entities', () => {
  const engine = new RoleplayMemoryEngine();
  const id = 'location:venue:sync-regression';
  engine.geography.registerLocation({
    id,
    kind: 'venue',
    canonicalName: 'Sync Regression Venue',
    countryId: 'country:ID',
    parentId: 'location:region:bali',
    aliases: [{ value: 'Sync Test Hall', kind: 'nickname', source: 'test fixture' }],
    source: 'test fixture',
  });
  assert.deepEqual(engine.syncWorldPlacesFromGeography(), [id]);
  assert.equal(engine.worldState.hasEntity(id), true);
  assert.deepEqual(engine.syncWorldPlacesFromGeography(), []);

  const preservedId = 'location:venue:preserved-world-entity';
  engine.geography.registerLocation({
    id: preservedId,
    kind: 'venue',
    canonicalName: 'Geographic Canonical Name',
    countryId: 'country:ID',
    parentId: 'location:region:bali',
    aliases: [],
    source: 'test fixture',
  });
  engine.registerWorldEntity({
    id: preservedId,
    kind: 'place',
    name: 'Host-Owned World Name',
    source: 'host integration',
    reviewStatus: 'accepted',
  });
  assert.deepEqual(engine.syncWorldPlacesFromGeography(), []);
  assert.equal(engine.worldState.getEntity(preservedId).name, 'Host-Owned World Name');
});
