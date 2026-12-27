const test = require('node:test');
const assert = require('node:assert/strict');
const {
  resolveRoleplayMode,
  renderRoleplayModePrompt,
} = require('../dist/roleplayMode.js');
const { RoleplayMemoryEngine } = require('../dist/roleplayMemoryEngine.js');

const at = 1_800_000_000_000;

test('an explicit D&D request selects fantasy tabletop presentation and an unspecified-edition ruleset', () => {
  const result = resolveRoleplayMode(null, {
    text: "Let's start a D&D roleplay.",
    recordedAt: at,
  });

  assert.equal(result.changed, true);
  assert.equal(result.profile.genre, 'fantasy');
  assert.equal(result.profile.purpose, 'tabletop-rpg');
  assert.equal(result.profile.formatId, 'dnd-tabletop');
  assert.equal(result.profile.ruleset, 'D&D-compatible; edition unspecified');
  assert.match(result.promptBlock, /Act as the GM\/narrator/);
  assert.match(result.promptBlock, /Do not assume a D&D edition/);
});

test('incidental in-world vocabulary does not switch an active campaign', () => {
  const dnd = resolveRoleplayMode(null, {
    text: 'Please run a D&D campaign.',
    recordedAt: at,
  }).profile;
  const next = resolveRoleplayMode(dnd, {
    text: 'A dragon flies over the mountain and the villagers panic.',
    recordedAt: at + 1,
  });

  assert.equal(next.changed, false);
  assert.equal(next.profile.formatId, 'dnd-tabletop');
  assert.match(next.promptBlock, /ACTIVE ROLEPLAY MODE/);
});

test('an explicit switch back to a modern CEO simulation replaces fantasy formatting', () => {
  const dnd = resolveRoleplayMode(null, {
    text: 'Switch to a D&D roleplay.',
    recordedAt: at,
  }).profile;
  const modern = resolveRoleplayMode(dnd, {
    text: 'Switch back to my usual modern roleplay as CEO at NBC.',
    recordedAt: at + 1,
  });

  assert.equal(modern.changed, true);
  assert.equal(modern.profile.genre, 'modern');
  assert.equal(modern.profile.purpose, 'simulation');
  assert.equal(modern.profile.formatId, 'modern-simulation');
  assert.match(modern.promptBlock, /immersive modern-world simulation/);
  assert.match(modern.promptBlock, /Do not introduce dice/);
  assert.doesNotMatch(modern.promptBlock, /GM\/narrator|D&D-compatible/);
});

test('switching from modern simulation to D&D resets the presentation contract', () => {
  const modern = resolveRoleplayMode(null, {
    text: 'Start a modern CEO business simulation roleplay.',
    recordedAt: at,
  }).profile;
  const dnd = resolveRoleplayMode(modern, {
    text: 'Now start a Dungeons & Dragons campaign.',
    recordedAt: at + 1,
  });

  assert.equal(dnd.changed, true);
  assert.equal(dnd.profile.genre, 'fantasy');
  assert.equal(dnd.profile.formatId, 'dnd-tabletop');
  assert.doesNotMatch(dnd.promptBlock, /NO RPG LEAKAGE/);
});

test('a casual mention of D&D does not create a campaign mode', () => {
  const result = resolveRoleplayMode(null, {
    text: 'I watched a documentary about the history of D&D yesterday.',
    recordedAt: at,
  });

  assert.equal(result.profile, null);
  assert.equal(result.changed, false);
  assert.equal(result.promptBlock, '');
});

test('a casual reference to a D&D campaign does not override an existing modern campaign', () => {
  const modern = resolveRoleplayMode(null, {
    text: 'Start my modern CEO business simulation roleplay.',
    recordedAt: at,
  }).profile;
  const next = resolveRoleplayMode(modern, {
    text: 'I found an old book about a D&D campaign setting.',
    recordedAt: at + 1,
  });

  assert.equal(next.changed, false);
  assert.equal(next.profile.formatId, 'modern-simulation');
});

test('wanting to read about D&D does not change a modern campaign', () => {
  const modern = resolveRoleplayMode(null, {
    text: 'Start a modern CEO roleplay.',
    recordedAt: at,
  }).profile;
  const next = resolveRoleplayMode(modern, {
    text: 'I want to read a book about D&D history.',
    recordedAt: at + 1,
  });

  assert.equal(next.changed, false);
  assert.equal(next.profile.formatId, 'modern-simulation');
});

test('ambiguous mixed genre configuration does not bootstrap a guessed mode', () => {
  const result = resolveRoleplayMode(null, {
    text: 'Continue the scene.',
    campaignContext: 'Roleplay configuration for a modern CEO business simulation. The lorebook also contains a D&D campaign example.',
    recordedAt: at,
  });

  assert.equal(result.profile, null);
  assert.equal(result.changed, false);
});

test('a new session can bootstrap a strong modern CEO profile from its roleplay configuration', () => {
  const result = resolveRoleplayMode(null, {
    text: 'Continue the current scene.',
    campaignContext: 'Roleplay persona: the user is the CEO of a modern company; use realistic corporate operations and business simulation.',
    recordedAt: at,
  });

  assert.equal(result.changed, true);
  assert.equal(result.profile.genre, 'modern');
  assert.equal(result.profile.purpose, 'simulation');
  assert.equal(result.reason.includes('bootstrapped'), true);
});

test('mode profiles survive snapshot round trips and v5 snapshots migrate without inventing a mode', () => {
  const engine = new RoleplayMemoryEngine();
  engine.resolveRoleplayMode({ text: 'Start a D&D roleplay.', recordedAt: at });
  const snapshot = engine.toJSON();

  assert.equal(snapshot.version, 6);
  assert.equal(snapshot.roleplayMode.formatId, 'dnd-tabletop');

  const restored = RoleplayMemoryEngine.fromJSON(snapshot);
  assert.equal(restored.getRoleplayMode().formatId, 'dnd-tabletop');

  const oldSnapshot = { ...snapshot, version: 5 };
  delete oldSnapshot.roleplayMode;
  const migrated = RoleplayMemoryEngine.fromJSON(oldSnapshot);

  assert.equal(migrated.toJSON().version, 6);
  assert.equal(migrated.getRoleplayMode(), null);
});
