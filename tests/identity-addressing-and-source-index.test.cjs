const test = require('node:test');
const assert = require('node:assert/strict');
const { RoleplayMemoryEngine } = require('../dist/roleplayMemoryEngine.js');
const { IncrementalMemoryIndex } = require('../dist/incrementalMemoryIndex.js');
const { LorebookSearch } = require('../dist/lorebookSearch.js');
const { planContext } = require('../dist/contextPlanner.js');
const { buildLorebookCatalog } = require('../dist/entityCatalog.js');

test('character prompt profiles keep canonical names primary over role and title labels', () => {
  const plan = planContext(new LorebookSearch(), {
    maxContextTokens: 4096,
    maxOutputTokens: 512,
    loreShare: 0.8,
    query: 'CEO is joining the board meeting',
    messages: [],
    characters: [{
      id: 'character:dan',
      name: 'Dan',
      role: 'CEO and Founder',
      description: 'A founder who grew up in a rural village.',
    }],
  });

  assert.equal(plan.characters.length, 1);
  assert.equal(plan.characters[0].name, 'Dan');
  assert.match(plan.characters[0].rendered, /Name: Dan/);
  assert.match(plan.characters[0].rendered, /canonical personal name and the default way to refer to or address them/);
  assert.match(plan.characters[0].rendered, /role\/title is descriptive status, not a replacement name/i);
  assert.match(plan.characters[0].rendered, /do not use it as a repetitive stock vocative/);
});

test('current scene wording activates the Indonesian no-stacking rule without profile address metadata', () => {
  const plan = planContext(new LorebookSearch(), {
    maxContextTokens: 4096,
    maxOutputTokens: 512,
    loreShare: 0.8,
    query: 'Mas Abang Dhanendra, please wait by the kitchen.',
    messages: [],
    characters: [{ id: 'character:dhanendra', name: 'Dhanendra' }],
  });

  assert.equal(plan.characters.length, 1);
  assert.match(plan.characters[0].rendered, /never use both "Mas" and "Abang" to address this same person in one sentence/);
});

test('explicit biological parentage outranks aunt/courtesy labels and stays distinct from household caregiving', () => {
  const knownBy = ['character:arkan', 'character:dhanu', 'character:nadia', 'character:vanya'];
  const characters = [
    {
      id: 'character:arkan',
      name: 'Arkan',
      age: 4,
      relationshipFacts: [
        {
          relatedCharacterId: 'character:vanya',
          relatedCharacterName: 'Vanya',
          relationship: 'biological mother, not aunt',
          biological: true,
          coResident: false,
          knownByCharacterIds: knownBy,
          details: 'Arkan has been told repeatedly that Vanya is his real mother and understands this.',
        },
        {
          relatedCharacterId: 'character:dhanu',
          relatedCharacterName: 'Dhanu',
          relationship: 'biological father',
          biological: true,
          coResident: true,
          knownByCharacterIds: knownBy,
        },
        {
          relatedCharacterId: 'character:nadia',
          relatedCharacterName: 'Nadia',
          relationship: "stepmother (father's wife and household caregiver), not biological mother",
          biological: false,
          coResident: true,
          knownByCharacterIds: knownBy,
          details: 'Arkan loves Nadia and calls her Bunda as his mother in daily family life.',
        },
      ],
    },
    {
      id: 'character:vanya',
      name: 'Vanya',
      relationships: ['Vanya is Nadia’s cousin on Nadia’s father’s side. This cousin relationship does not make Vanya Arkan’s aunt.'],
      relationshipFacts: [{
        relatedCharacterId: 'character:arkan',
        relatedCharacterName: 'Arkan',
        relationship: 'biological son',
        biological: true,
        knownByCharacterIds: knownBy,
        details: 'Vanya is Arkan’s real mother.',
      }],
    },
    { id: 'character:dhanu', name: 'Dhanu' },
    { id: 'character:nadia', name: 'Nadia', relationships: ['Vanya is Nadia’s cousin on her father’s side.'] },
  ];
  const plan = planContext(new LorebookSearch(), {
    maxContextTokens: 8192,
    maxOutputTokens: 512,
    loreShare: 0.8,
    query: 'Arkan meets Vanya at the wedding with Dhanu and Nadia.',
    messages: [],
    characterBudgetTokens: 3000,
    characters,
  });

  const arkan = plan.characters.find(character => character.id === 'character:arkan');
  const vanya = plan.characters.find(character => character.id === 'character:vanya');
  assert.ok(arkan, 'Arkan profile is active');
  assert.ok(vanya, 'Vanya profile is active');
  assert.match(arkan.rendered, /Vanya: biological mother, not aunt \(biological\)/);
  assert.match(arkan.rendered, /Arkan has been told repeatedly that Vanya is his real mother and understands this/);
  assert.match(arkan.rendered, /Nadia: stepmother.*co-resident household/);
  assert.match(arkan.rendered, /Do not replace a biological parent with an aunt\/uncle/);
  assert.match(arkan.rendered, /DIRECT MATERNAL ADDRESS: When Arkan speaks directly to Vanya.*Mama.*Ibu.*Tante.*Aunty/);
  assert.match(arkan.rendered, /STEP-PARENT BOND: Nadia is an established step-parent.*Bunda/);
  assert.match(vanya.rendered, /Arkan: biological son \(biological\)/);
});

test('lorebook parser links an explicitly identified biological mother to her child', () => {
  const catalog = buildLorebookCatalog([
    '1. KARAKTER',
    '* Dhanendra',
    '  - Dhanendra adalah anak kandung Dhanu.',
    '  - Nadia adalah ibu kandung Dhanendra.',
    '* Dhania',
    '  - Dhania adalah anak kandung Dhanu.',
    '  - Nadia adalah ibu kandung Dhania.',
    '* Dhattan',
    '  - Dhattan adalah anak kandung Dhanu.',
    '  - Nadia adalah ibu kandung Dhattan.',
    '* Nareswari',
    '  - Nareswari adalah anak kandung Dhanu.',
    '  - Nadia adalah ibu kandung Nareswari.',
    '* Kira',
    '  - Kira adalah anak kandung Dhanu.',
    '  - Nadia adalah ibu kandung Kira.',
    '* Arkan',
    '  - Arkan adalah anak kandung Vanya. Arkan sudah diberi tahu berulang kali bahwa Vanya adalah ibu kandungnya.',
    '  - Arkan tinggal bersama Dhanu dan Nadia, bukan Vanya.',
    '  - Arkan memanggil Nadia Bunda dan menyayanginya seperti ibu.',
    '* Vanya',
    '  - Vanya adalah ibu kandung Arkan.',
    '  - Dhanu adalah ayah kandung Arkan.',
    '* Nadia',
    '  - Nadia adalah istri Dhanu dan tinggal satu rumah bersama Arkan.',
    '* Dhanu',
    '  - Dhanu adalah ayah kandung Arkan dan CEO perusahaan.',
    '2. TEMPAT',
    '* Rumah keluarga',
  ].join('\n'));

  const arkan = catalog.characters.find(character => character.name === 'Arkan');
  const vanya = catalog.characters.find(character => character.name === 'Vanya');
  assert.ok(arkan, 'Arkan is parsed as a character');
  const familyChildren = ['Dhanendra', 'Dhania', 'Dhattan', 'Nareswari', 'Kira', 'Arkan'].map(name => catalog.characters.find(character => character.name === name));
  assert.ok(familyChildren.every(Boolean), 'all six children remain separate canonical character records');
  assert.equal(familyChildren.length, 6, 'Dhanu has six distinct children in the household model');
  for (const child of familyChildren.slice(0, 5)) {
    assert.ok(child?.relationshipFacts?.some(fact => fact.relatedCharacterName === 'Nadia' && fact.biological), 'Nadia is the biological mother of each of her five children');
    assert.ok(child?.relationshipFacts?.some(fact => fact.relatedCharacterName === 'Dhanu' && fact.biological), 'Dhanu is the biological father of each of Nadia’s five children');
  }

  assert.ok(vanya, 'Vanya is parsed as a character');
  assert.ok(arkan.relationshipFacts?.some(fact =>
    fact.relatedCharacterId === vanya.id &&
    fact.relationship === 'biological mother' &&
    fact.biological === true &&
    fact.knownByCharacterIds?.includes(arkan.id) &&
    fact.knownByCharacterIds?.includes(vanya.id)
  ), 'parser creates a biological-mother edge and records that Arkan knows it');
  assert.ok(vanya.relationshipFacts?.some(fact =>
    fact.relatedCharacterId === arkan.id && fact.relationship === 'biological child'
  ), 'the relationship is represented in both character directions');
  assert.ok(vanya.relationshipFacts?.find(fact => fact.relatedCharacterId === arkan.id)?.knownByCharacterIds?.includes(vanya.id), 'the biological mother retains her own knowledge of the relationship');
  const dhanu = catalog.characters.find(character => character.name === 'Dhanu');
  const nadia = catalog.characters.find(character => character.name === 'Nadia');
  assert.ok(dhanu && nadia, 'household members are parsed as characters');
  assert.ok(arkan.relationshipFacts?.some(fact => fact.relatedCharacterId === dhanu.id && fact.coResident), 'Arkan co-residence with Dhanu is explicit');
  assert.ok(arkan.relationshipFacts?.some(fact => fact.relatedCharacterId === nadia.id && fact.coResident), 'Arkan co-residence with Nadia is explicit');
  assert.ok(arkan.relationshipFacts?.some(fact => fact.relatedCharacterId === nadia.id && /stepmother/.test(fact.relationship) && !fact.biological && /Bunda/.test(fact.details ?? '')), 'Nadia is derived as Arkan’s non-biological stepmother with the established Bunda address preserved: ' + JSON.stringify(arkan.relationshipFacts));
  assert.ok(arkan.relationshipFacts?.find(fact => fact.relatedCharacterId === vanya.id)?.knownByCharacterIds?.includes(nadia.id), 'Nadia is included in the explicit knowledge boundary for Arkan’s biological mother relationship');
  assert.ok(nadia.relationshipFacts?.some(fact => fact.relatedCharacterId === arkan.id && /stepchild/.test(fact.relationship) && fact.knownByCharacterIds?.includes(nadia.id)), 'the step-parent relationship is represented in Nadia’s profile as well as Arkan’s');
  assert.ok(arkan.relationshipFacts?.some(fact => fact.relatedCharacterId === dhanu.id && fact.biological && /father/.test(fact.relationship)), 'Dhanu is parsed as Arkan’s biological father');
  assert.ok(!arkan.relationshipFacts?.some(fact => fact.relatedCharacterId === vanya.id && fact.coResident), 'Vanya is not inferred as a co-resident from the negated clause');
});

test('shared-parent statements link a child to both biological parents', () => {
  const catalog = buildLorebookCatalog([
    '1. KARAKTER',
    '* Arkan',
    '  - Arkan is a biological child of Dhanu and Vanya.',
    '* Dhanu',
    '  - Dhanu had Arkan with Vanya outside marriage. Dhanu is the father.',
    '* Vanya',
    '  - Vanya is Nadia’s cousin and Arkan’s real mother.',
    '2. TEMPAT',
    '* Wedding venue',
  ].join('\n'));

  const arkan = catalog.characters.find(character => character.name === 'Arkan');
  const dhanu = catalog.characters.find(character => character.name === 'Dhanu');
  const vanya = catalog.characters.find(character => character.name === 'Vanya');
  assert.ok(arkan && dhanu && vanya, 'all three canonical family members are parsed: ' + catalog.characters.map(character => character.name).join('|'));
  assert.ok(arkan.relationshipFacts?.some(fact => fact.relatedCharacterId === dhanu.id && fact.biological), 'shared-parent wording identifies Dhanu as a biological parent');
  assert.ok(arkan.relationshipFacts?.some(fact => fact.relatedCharacterId === vanya.id && fact.biological), 'shared-parent wording identifies Vanya as a biological parent');
});

test('NPC relationship facts respect explicit character knowledge boundaries', () => {
  const plan = planContext(new LorebookSearch(), {
    maxContextTokens: 4096,
    maxOutputTokens: 512,
    loreShare: 0.8,
    query: 'Arkan meets Vanya at the wedding.',
    messages: [],
    perspectiveCharacterId: 'character:staff',
    recognizedCharacterIds: ['character:arkan', 'character:vanya'],
    characters: [{
      id: 'character:arkan',
      name: 'Arkan',
      relationshipFacts: [{
        relatedCharacterId: 'character:vanya',
        relatedCharacterName: 'Vanya',
        relationship: 'biological mother',
        biological: true,
        knownByCharacterIds: ['character:arkan', 'character:dhanu'],
      }],
    }, {
      id: 'character:vanya',
      name: 'Vanya',
    }],
  });

  const arkan = plan.characters.find(character => character.id === 'character:arkan');
  assert.ok(arkan, 'recognized identity can be included without revealing private relationship facts');
  assert.doesNotMatch(arkan.rendered, /biological mother/);
});

test('namespace-prefix lookup returns only matching lorebook source buckets', () => {
  const engine = new RoleplayMemoryEngine();
  engine.importLorebookChunks('lorebook:family', [
    { id: 'child', title: 'Dhanendra', text: 'Dhanendra is the first son.', keys: ['Dhanendra'], order: 1 },
    { id: 'household', title: 'Household', text: 'Mbak Siti works in the household.', keys: ['Mbak Siti'], order: 2 },
  ]);
  engine.importLorebookChunks('lorebook:family-archive', [
    { id: 'old', title: 'Old family note', text: 'An archived family note.', keys: ['archive'], order: 1 },
  ]);
  engine.importLorebookChunks('lorebook:unrelated', [
    { id: 'company', title: 'Company', text: 'Dan founded the company.', keys: ['Dan'], order: 1 },
  ]);

  const family = engine.index.listRecordsBySourcePrefix('lorebook:family:');
  assert.equal(family.length, 2);
  assert.ok(family.every(record => record.sourceId.startsWith('lorebook:family:')));
  assert.equal(engine.index.listRecordsBySourcePrefix('lorebook:family-archive:').length, 1);
  assert.equal(engine.index.listRecordsBySourcePrefix('lorebook:missing:').length, 0);
});

test('Indonesian kinship honorifics remain separate from personal names and are never stacked', () => {
  const plan = planContext(new LorebookSearch(), {
    maxContextTokens: 4096,
    maxOutputTokens: 512,
    loreShare: 0.8,
    query: 'Abang Dhanendra is helping with the toy train',
    messages: [],
    catalog: {
      characters: [{
        id: 'character:dhanendra',
        name: 'Dhanendra',
        aliases: ['Abang'],
        age: '7',
        relationships: ['Dan and his wife agreed to call their first son Abang Dhanendra in daily family conversation.'],
        addressing: ['Family: Abang Dhanendra; Javanese household staff: Mas Dhanendra.'],
        facts: [],
        source: 'synthetic fixture',
        confidence: 1,
      }],
      assets: [],
      warnings: [],
      stats: { characters: 1, assets: 0, bytes: 0, lines: 1 },
    },
  });

  assert.equal(plan.characters.length, 1);
  const rendered = plan.characters[0].rendered;
  assert.match(rendered, /Name: Dhanendra/);
  assert.doesNotMatch(rendered, /Aliases: Abang/);
  assert.match(rendered, /Family: Abang Dhanendra; Javanese household staff: Mas Dhanendra\./);
  assert.match(rendered, /never stack them as "Mas Abang Dhanendra"/);
  assert.match(rendered, /not personal names/);
});

test('incremental memory index keeps source reverse lookups correct across moves, removals, and restore', () => {
  const engine = new RoleplayMemoryEngine();
  const record = engine.ingest({
    id: 'source:alpha',
    sourceType: 'user-turn',
    text: 'Dan founded the company.',
    reviewStatus: 'accepted',
  }).records[0];

  const moved = { ...record, sourceId: 'source:beta' };
  const moveResult = engine.index.syncSource('source:beta', [moved]);
  assert.deepEqual(moveResult.updated, [record.id]);
  assert.equal(engine.index.listRecords('source:alpha').length, 0);
  assert.deepEqual(engine.index.listRecords('source:beta').map(item => item.id), [record.id]);

  const snapshot = engine.index.snapshot();
  const restored = IncrementalMemoryIndex.fromSnapshot(snapshot, [moved]);
  assert.deepEqual(restored.listRecords('source:beta').map(item => item.id), [record.id]);

  const removal = restored.syncSource('source:beta', []);
  assert.deepEqual(removal.removed, [record.id]);
  assert.equal(restored.listRecords('source:beta').length, 0);
  assert.equal(restored.listRecords('source:alpha').length, 0);
});
