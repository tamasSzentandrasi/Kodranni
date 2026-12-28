import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { skillThreshold } from '@kodranni/domain';
import { openSqliteStore, seedDemoCampaign } from '@kodranni/store';
import {
  deskAddAxis,
  deskAddNpc,
  deskConfirmDegrade,
  deskDismissDegrade,
  deskEditCharacter,
  deskExertion,
  deskFoundFortunes,
  deskFoundationStep,
  deskHarmStep,
  deskLabelHue,
  deskMarkDead,
  deskPlace,
  deskProposeDegrade,
  deskRemoveAxis,
  deskRemoveCharacter,
  deskRenameAxis,
  deskSetAxisLook,
  deskSetFortuneLevel,
  deskSetFortuneLook,
  deskSetMyths,
  deskSkillStep,
  deskStabilise,
} from '../src/index.js';

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function demoStore() {
  const dir = mkdtempSync(join(tmpdir(), 'kod-desk-'));
  dirs.push(dir);
  const store = openSqliteStore(join(dir, 'c.sqlite'));
  seedDemoCampaign(store);
  return store;
}

function storeHealingRoll(store: ReturnType<typeof demoStore>, slug: string, id = `heal-${slug}`) {
  const ch = store.getCharacterBySlug(slug);
  if (!ch) throw new Error(`unknown character: ${slug}`);
  store.insertRoll({
    id,
    ts: new Date().toISOString(),
    characterId: ch.id,
    data: { skill: 'Herbalism', characterSlug: slug, stabiliseFor: slug, marks: 0 },
  });
}

describe('desk fortunes and myths', () => {
  it('stores a state before founding and founds on confirm', () => {
    const store = demoStore();
    const community = store.getCommunity();
    delete community.fortunesFoundedAt;
    delete community.fortuneMeta;
    store.putCommunity(community);
    deskSetFortuneLevel(store, 'vitality', 0);
    expect(store.getCommunity().fortunesFoundedAt).toBeUndefined();
    expect(store.getCommunity().fortunes.vitality).toBe(0);
    deskFoundFortunes(store);
    expect(store.getCommunity().fortunesFoundedAt).toBeTruthy();
    deskSetFortuneLevel(store, 'cohesion', 3);
    expect(store.getCommunity().fortunes.cohesion).toBe(3);
    expect(store.getCommunity().fortuneMeta?.cohesion?.source).toBe('st');
    store.close();
  });

  it('keeps three myths and five rows', () => {
    const store = demoStore();
    expect(() =>
      deskSetMyths(store, [
        { title: 'A', effects: [] },
        { title: 'B', effects: [] },
        { title: 'C', effects: [] },
        { title: 'D', effects: [] },
      ]),
    ).toThrow(/three/);
    const effects = [1, 2, 3, 4, 5, 6].map((n) => ({
      kind: 'advantage' as const,
      label: `row ${n}`,
    }));
    expect(() => deskSetMyths(store, [{ title: 'A', effects }])).toThrow(/five/);
    deskSetMyths(store, [
      {
        title: 'The Price',
        effects: [{ kind: 'advantage', label: 'Advantage', match: 'against slavers' }],
      },
    ]);
    expect(store.getCommunity().myths).toHaveLength(1);
    expect(store.getCommunity().myths[0]?.effects[0]?.match).toBe('against slavers');
    store.close();
  });
});

describe('desk diagram', () => {
  it('lands a new NPC in Unassigned and files them by drag', () => {
    const store = demoStore();
    const npc = deskAddNpc(store, 'Hilda Gate');
    const placed = store
      .getCommunity()
      .placements.filter((p) => p.characterSlug === npc.slug);
    expect(placed).toHaveLength(0);
    deskPlace(store, {
      slug: npc.slug,
      name: npc.name,
      from: { kind: 'unassigned' },
      to: { kind: 'rung', axis: 'Arms', tier: 'Trusted' },
      copy: false,
    });
    deskPlace(store, {
      slug: npc.slug,
      name: npc.name,
      from: { kind: 'rung', axis: 'Arms', tier: 'Trusted' },
      to: { kind: 'rung', axis: 'Faith', tier: 'Acknowledged' },
      copy: true,
    });
    const rows = store.getCommunity().placements.filter((p) => p.characterSlug === npc.slug);
    expect(rows.map((p) => p.axis).sort()).toEqual(['Arms', 'Faith']);
    deskPlace(store, {
      slug: npc.slug,
      name: npc.name,
      from: { kind: 'rung', axis: 'Arms', tier: 'Trusted' },
      to: { kind: 'porch' },
      copy: false,
    });
    const after = store.getCommunity();
    expect(after.placements.some((p) => p.characterSlug === npc.slug)).toBe(false);
    expect(after.outsiders.some((o) => o.characterSlug === npc.slug)).toBe(true);
    expect(() =>
      deskPlace(store, {
        slug: npc.slug,
        name: npc.name,
        from: { kind: 'porch' },
        to: { kind: 'rung', axis: 'Coin', tier: 'Outcast' },
        copy: true,
      }),
    ).toThrow(/outsider/i);
    store.close();
  });

  it('copies onto an empty ruler and refuses a taken seat', () => {
    const store = demoStore();
    const npc = deskAddNpc(store, 'Hilda Gate');
    deskPlace(store, {
      slug: npc.slug,
      name: npc.name,
      from: { kind: 'unassigned' },
      to: { kind: 'rung', axis: 'Coin', tier: 'Honoured' },
      copy: false,
    });
    const ruler = store.getCommunity().ruler;
    if (!ruler) {
      deskPlace(store, {
        slug: npc.slug,
        name: npc.name,
        from: { kind: 'rung', axis: 'Coin', tier: 'Honoured' },
        to: { kind: 'ruler' },
        copy: true,
      });
      const community = store.getCommunity();
      expect(community.ruler).toBe(npc.name);
      expect(community.placements.some((p) => p.characterSlug === npc.slug)).toBe(true);
    } else {
      expect(() =>
        deskPlace(store, {
          slug: npc.slug,
          name: npc.name,
          from: { kind: 'rung', axis: 'Coin', tier: 'Honoured' },
          to: { kind: 'ruler' },
          copy: true,
        }),
      ).toThrow(/taken/i);
    }
    store.close();
  });

  it('copies between ladders and refuses a second seat on a ladder that already has the name', () => {
    const store = demoStore();
    const npc = deskAddNpc(store, 'Hilda Gate');
    deskPlace(store, {
      slug: npc.slug,
      name: npc.name,
      from: { kind: 'unassigned' },
      to: { kind: 'rung', axis: 'Arms', tier: 'Trusted' },
      copy: false,
    });
    expect(() =>
      deskPlace(store, {
        slug: npc.slug,
        name: npc.name,
        from: { kind: 'rung', axis: 'Arms', tier: 'Trusted' },
        to: { kind: 'rung', axis: 'Arms', tier: 'Honoured' },
        copy: true,
      }),
    ).toThrow(/already on this ladder/i);
    expect(
      store.getCommunity().placements.filter((p) => p.characterSlug === npc.slug),
    ).toEqual([expect.objectContaining({ axis: 'Arms', tier: 'Trusted' })]);
    deskPlace(store, {
      slug: npc.slug,
      name: npc.name,
      from: { kind: 'rung', axis: 'Arms', tier: 'Trusted' },
      to: { kind: 'rung', axis: 'Faith', tier: 'Acknowledged' },
      copy: true,
    });
    expect(() =>
      deskPlace(store, {
        slug: npc.slug,
        name: npc.name,
        from: { kind: 'rung', axis: 'Arms', tier: 'Trusted' },
        to: { kind: 'rung', axis: 'faith', tier: 'Honoured' },
        copy: true,
      }),
    ).toThrow(/already on this ladder/i);
    const rows = store.getCommunity().placements.filter((p) => p.characterSlug === npc.slug);
    expect(rows).toHaveLength(2);
    expect(rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ axis: 'Arms', tier: 'Trusted' }),
        expect.objectContaining({ axis: 'Faith', tier: 'Acknowledged' }),
      ]),
    );
    deskPlace(store, {
      slug: npc.slug,
      name: npc.name,
      from: { kind: 'rung', axis: 'Arms', tier: 'Trusted' },
      to: { kind: 'rung', axis: 'Arms', tier: 'Outcast' },
      copy: false,
    });
    const moved = store.getCommunity().placements.filter((p) => p.characterSlug === npc.slug);
    expect(moved.filter((p) => p.axis === 'Arms')).toEqual([
      expect.objectContaining({ tier: 'Outcast' }),
    ]);
    expect(moved.filter((p) => p.axis === 'Faith')).toHaveLength(1);
    store.close();
  });
});

describe('desk sheet', () => {
  it('allows foundation 0 and 4, and keeps harm at 3 until stabilise', () => {
    const store = demoStore();
    const slug = 'tomaso';
    deskFoundationStep(store, slug, 'Strength', 4);
    expect(store.getCharacterBySlug(slug)?.foundations.Strength).toBe(4);
    deskFoundationStep(store, slug, 'Strength', -1);
    deskFoundationStep(store, slug, 'Strength', -1);
    deskFoundationStep(store, slug, 'Strength', -1);
    deskFoundationStep(store, slug, 'Strength', -1);
    expect(store.getCharacterBySlug(slug)?.foundations.Strength).toBe(0);
    const ch = store.getCharacterBySlug(slug)!;
    const fever = ch.harm.Fever ?? 0;
    for (let i = fever; i < 3; i += 1) deskHarmStep(store, slug, 'Fever', 1);
    expect(store.getCharacterBySlug(slug)?.dying).toBe(true);
    expect(store.getCharacterBySlug(slug)?.harm.Fever).toBe(3);
    expect(() => deskHarmStep(store, slug, 'Fever', -1)).toThrow(/stabilise/i);
    expect(() => deskStabilise(store, slug)).toThrow(/care roll/);
    expect(store.getCharacterBySlug(slug)?.dying).toBe(true);
    storeHealingRoll(store, slug);
    deskStabilise(store, slug);
    expect(store.getCharacterBySlug(slug)?.dying).toBe(false);
    expect(store.getCharacterBySlug(slug)?.harm.Fever).toBe(3);
    deskHarmStep(store, slug, 'Fever', -1);
    expect(store.getCharacterBySlug(slug)?.harm.Fever).toBe(2);
    expect(store.getCharacterBySlug(slug)?.dying).toBe(false);
    deskSkillStep(store, slug, 'Slash', 0, 2);
    const raised = store.getCharacterBySlug(slug)?.skills.find((s) => s.name === 'Slash');
    expect(raised?.practice).toBeGreaterThanOrEqual(2);
    const before = raised?.practice ?? 0;
    deskSkillStep(store, slug, 'Slash', 0, -1);
    const lowered = store.getCharacterBySlug(slug)?.skills.find((s) => s.name === 'Slash');
    expect(lowered?.practice).toBe(before - 1);
    deskSkillStep(store, slug, 'Slash', 1, 0);
    deskSkillStep(store, slug, 'Slash', 1, 0);
    deskSkillStep(store, slug, 'Slash', 1, 0);
    const atThree = store.getCharacterBySlug(slug)?.skills.find((s) => s.name === 'Slash');
    expect(atThree?.rating).toBe(3);
    const held = atThree?.practice ?? 0;
    deskSkillStep(store, slug, 'Slash', 0, 4);
    expect(store.getCharacterBySlug(slug)?.skills.find((s) => s.name === 'Slash')?.practice).toBe(held);
    store.close();
  });

  it('levels a Skill when a Foundation edit cuts the bar under its Practice', () => {
    const store = demoStore();
    const slug = 'tomaso';
    const ch = store.getCharacterBySlug(slug)!;
    const row = ch.skills.find((skill) => skill.name === 'Carpentry & Masonry')!;
    row.practice = 36;
    store.putCharacter(ch);
    deskFoundationStep(store, slug, 'Strength', 1);
    const after = store.getCharacterBySlug(slug)!;
    const skill = after.skills.find((item) => item.name === 'Carpentry & Masonry')!;
    expect(after.foundations.Strength).toBe(3);
    expect(skill.rating).toBe(3);
    expect(skill.practice).toBe(0);
    expect(skill.threshold).toBe(skillThreshold(3, 3));
    const other = after.skills.find((item) => item.name === 'Engineering & Design')!;
    expect(other.rating).toBe(2);
    store.close();
  });

  it('leaves Dying off after stabilise until a track reaches 3 again', () => {
    const store = demoStore();
    const slug = 'tomaso';
    const ch = store.getCharacterBySlug(slug)!;
    const fever = ch.harm.Fever ?? 0;
    const bleeding = ch.harm.Bleeding ?? 0;
    for (let i = fever; i < 3; i += 1) deskHarmStep(store, slug, 'Fever', 1);
    expect(store.getCharacterBySlug(slug)?.dying).toBe(true);
    storeHealingRoll(store, slug, 'heal-rise');
    deskStabilise(store, slug);
    deskHarmStep(store, slug, 'Bleeding', 1);
    expect(store.getCharacterBySlug(slug)?.dying).toBe(false);
    expect(store.getCharacterBySlug(slug)?.harm.Bleeding).toBe(bleeding + 1);
    expect(store.getCharacterBySlug(slug)?.harm.Fever).toBe(3);
    deskHarmStep(store, slug, 'Fever', 1);
    expect(store.getCharacterBySlug(slug)?.dying).toBe(true);
    expect(store.getCharacterBySlug(slug)?.harm.Fever).toBe(3);
    storeHealingRoll(store, slug, 'heal-again');
    deskStabilise(store, slug);
    deskHarmStep(store, slug, 'Fever', -1);
    expect(store.getCharacterBySlug(slug)?.dying).toBe(false);
    expect(store.getCharacterBySlug(slug)?.harm.Fever).toBe(2);
    deskHarmStep(store, slug, 'Fever', 1);
    expect(store.getCharacterBySlug(slug)?.dying).toBe(true);
    expect(store.getCharacterBySlug(slug)?.harm.Fever).toBe(3);
    storeHealingRoll(store, slug, 'heal-other');
    deskStabilise(store, slug);
    deskHarmStep(store, slug, 'Fever', -1);
    const bleedingNow = store.getCharacterBySlug(slug)?.harm.Bleeding ?? 0;
    for (let i = bleedingNow; i < 3; i += 1) deskHarmStep(store, slug, 'Bleeding', 1);
    expect(store.getCharacterBySlug(slug)?.dying).toBe(true);
    expect(store.getCharacterBySlug(slug)?.harm.Bleeding).toBe(3);
    expect(store.getCharacterBySlug(slug)?.harm.Fever).toBe(2);
    store.close();
  });

  it('R072 refuses to clear Dying without a Healing roll', () => {
    const store = demoStore();
    const slug = 'tomaso';
    const ch = store.getCharacterBySlug(slug)!;
    ch.dying = true;
    ch.harm.Fever = 3;
    store.putCharacter(ch);
    expect(() => deskStabilise(store, slug)).toThrow(/care roll/);
    expect(store.getCharacterBySlug(slug)?.dying).toBe(true);
    store.insertRoll({
      id: 'heal-undone',
      ts: new Date().toISOString(),
      characterId: ch.id,
      data: { skill: 'Healing', stabiliseFor: slug, marks: 0 },
    });
    store.appendEvent({
      type: 'RollUndone',
      payload: { rollId: 'heal-undone' },
    });
    expect(() => deskStabilise(store, slug)).toThrow(/care roll/);
    store.insertRoll({
      id: 'heal-kept',
      ts: new Date().toISOString(),
      characterId: ch.id,
      data: { skill: 'Herbalism', stabiliseFor: slug, marks: 0 },
    });
    deskStabilise(store, slug);
    const after = store.getCharacterBySlug(slug)!;
    expect(after.dying).toBe(false);
    expect(after.harm.Fever).toBe(3);
    store.close();
  });

  it('records a Trait on stabilise, and an empty name still clears Dying', () => {
    const store = demoStore();
    const slug = 'tomaso';
    const ch = store.getCharacterBySlug(slug)!;
    ch.dying = true;
    ch.harm.Fever = 3;
    store.putCharacter(ch);
    const before = store.getCharacterBySlug(slug)!.traits.length;
    storeHealingRoll(store, slug, 'heal-trait');
    deskStabilise(store, slug, { name: '  Lame left hand  ', note: '  the fever left it  ' });
    const healed = store.getCharacterBySlug(slug)!;
    expect(healed.dying).toBe(false);
    expect(healed.harm.Fever).toBe(3);
    expect(healed.traits.at(-1)).toEqual({ name: 'Lame left hand', note: 'the fever left it' });
    expect(healed.traits).toHaveLength(before + 1);
    healed.dying = true;
    store.putCharacter(healed);
    storeHealingRoll(store, slug, 'heal-empty');
    deskStabilise(store, slug, { name: '   ', note: 'ignored' });
    const again = store.getCharacterBySlug(slug)!;
    expect(again.dying).toBe(false);
    expect(again.harm.Fever).toBe(3);
    expect(again.traits).toHaveLength(before + 1);
    store.close();
  });

  it('proposes a time leap, confirms the rank drop, and keeps the proposal off the snapshot', () => {
    const store = demoStore();
    const slug = 'tomaso';
    const ch = store.getCharacterBySlug(slug)!;
    ch.skills = [
      { name: 'Slash', rating: 1, practice: 1, threshold: 96, foundation: 'Strength' },
      { name: 'Dodge', rating: 2, practice: 70, threshold: 72, foundation: 'Dexterity' },
      { name: 'Healing', rating: 0, practice: 0, threshold: 48, foundation: 'Resolve' },
    ];
    store.putCharacter(ch);
    const proposal = deskProposeDegrade(store, slug, 'standard', () => 0.25);
    expect(proposal.omen).toBe(6);
    expect(proposal.pool).toEqual(['Slash', 'Dodge']);
    expect(proposal.picked).toEqual(['Slash']);
    expect(JSON.stringify(store.toPublicSnapshot())).not.toContain('"picked"');
    const confirmed = deskConfirmDegrade(store, slug);
    const slash = confirmed.skills.find((skill) => skill.name === 'Slash')!;
    expect(slash.rating).toBe(0);
    expect(slash.practice).toBe(0);
    expect(slash.threshold).toBe(skillThreshold(0, confirmed.foundations.Strength ?? 1));
    expect(confirmed.skills.find((skill) => skill.name === 'Dodge')?.rating).toBe(2);
    expect(store.getDegradeProposal(slug)).toBeUndefined();
    const again = deskConfirmDegrade(store, slug);
    expect(again.skills.find((skill) => skill.name === 'Slash')?.rating).toBe(0);
    store.close();
  });

  it('confirms a time leap for a skill the catalog does not name', () => {
    const store = demoStore();
    const slug = 'tomaso';
    const ch = store.getCharacterBySlug(slug)!;
    ch.skills = [{ name: 'Handmade', rating: 1, practice: 10, threshold: 48, foundation: '' }];
    store.putCharacter(ch);
    store.putDegradeProposal(slug, {
      slug,
      mode: 'short',
      omen: 1,
      pool: ['Handmade'],
      picked: ['Handmade'],
    });
    const confirmed = deskConfirmDegrade(store, slug);
    const handmade = confirmed.skills.find((skill) => skill.name === 'Handmade');
    expect(handmade?.rating).toBe(0);
    expect(handmade?.practice).toBe(0);
    expect(store.getDegradeProposal(slug)).toBeUndefined();
    store.close();
  });

  it('dismisses a time leap without writing, and refuses a pick that left the pool', () => {
    const store = demoStore();
    const slug = 'tomaso';
    const ch = store.getCharacterBySlug(slug)!;
    ch.skills = [
      { name: 'Slash', rating: 1, practice: 1, threshold: 96, foundation: 'Strength' },
      { name: 'Dodge', rating: 1, practice: 40, threshold: 48, foundation: 'Dexterity' },
    ];
    store.putCharacter(ch);
    deskProposeDegrade(store, slug, 'standard', () => 0.25);
    deskDismissDegrade(store, slug);
    expect(store.getDegradeProposal(slug)).toBeUndefined();
    expect(store.getCharacterBySlug(slug)!.skills.find((skill) => skill.name === 'Slash')?.rating).toBe(1);

    const stale = store.getCharacterBySlug(slug)!;
    const draws = [0.5, 0];
    deskProposeDegrade(store, slug, 'short', () => draws.shift() ?? 0);
    stale.skills = stale.skills.map((skill) =>
      skill.name === 'Slash' ? { ...skill, rating: 0, practice: 0 } : skill,
    );
    store.putCharacter(stale);
    expect(() => deskConfirmDegrade(store, slug)).toThrow(/propose the time leap again/);
    expect(store.getCharacterBySlug(slug)!.skills.find((skill) => skill.name === 'Dodge')?.rating).toBe(1);
    expect(store.getDegradeProposal(slug)?.picked).toEqual(['Slash']);
    store.close();
  });

  it('keeps three to five ladders and clears a fortune icon', () => {
    const store = demoStore();
    expect(store.getCommunity().hierarchyAxes).toHaveLength(4);
    deskRemoveAxis(store, 'Blood');
    expect(store.getCommunity().hierarchyAxes).toEqual(['Arms', 'Faith', 'Coin']);
    expect(() => deskRemoveAxis(store, 'Coin')).toThrow(/three ladders/i);
    deskAddAxis(store, 'Salt');
    deskSetAxisLook(store, 'Salt', { hue: 200, icon: 'salt.png' });
    deskRenameAxis(store, 'Salt', 'Harbour');
    expect(store.getCommunity().axisLook?.Salt).toBeUndefined();
    expect(store.getCommunity().axisLook?.Harbour).toEqual({ hue: 200, icon: 'salt.png' });
    deskSetAxisLook(store, 'Harbour', { sat: 12, light: 90 });
    expect(store.getCommunity().axisLook?.Harbour).toEqual({
      hue: 200,
      icon: 'salt.png',
      sat: 12,
      light: 90,
    });
    deskSetFortuneLook(store, 'vitality', { icon: 'vitality-trial.png' });
    expect(store.getCommunity().fortuneLook?.vitality?.icon).toBe('vitality-trial.png');
    deskSetFortuneLook(store, 'vitality', { icon: '' });
    expect(store.getCommunity().fortuneLook?.vitality?.icon).toBeUndefined();
    deskSetFortuneLook(store, 'vitality', { hue: 10, sat: 0, light: 40 });
    expect(store.getCommunity().fortuneLook?.vitality).toMatchObject({
      hue: 10,
      sat: 0,
      light: 40,
    });
    const label = store.getCommunity().labels?.[0];
    expect(label?.id).toBeTruthy();
    deskLabelHue(store, label!.id, 20, { sat: 0, light: 80 });
    const dyed = store.getCommunity().labels?.find((l) => l.id === label!.id);
    expect(dyed?.hue).toBe(20);
    expect(dyed?.sat).toBe(0);
    expect(dyed?.light).toBe(80);
    store.close();
  });

  it('marks dead off the diagram and removes only when the name matches', () => {
    const store = demoStore();
    const slug = 'jakov';
    deskMarkDead(store, slug);
    const dead = store.getCharacterBySlug(slug);
    expect(dead?.status).toBe('dead');
    expect(
      store.getCommunity().placements.some((p) => p.characterSlug === slug),
    ).toBe(false);
    expect(() => deskRemoveCharacter(store, slug, 'nope')).toThrow(/name/i);
    deskRemoveCharacter(store, slug, dead!.name);
    expect(store.getCharacterBySlug(slug)).toBeUndefined();
    store.close();
  });

  it('keeps a dead character on the map and removes that node with the record', () => {
    const store = demoStore();
    store.putRelationMap({
      nodes: [
        { id: 'j', type: 'text', text: 'Jakov Bracco', x: 0, y: 0, width: 10, height: 10, slug: 'jakov' },
        { id: 't', type: 'text', text: 'Tomaso Fero', x: 1, y: 1, width: 10, height: 10, slug: 'tomaso' },
      ],
      edges: [{ id: 'e', fromNode: 'j', toNode: 't', label: 'kin' }],
    });
    deskMarkDead(store, 'jakov');
    expect(store.getCharacterBySlug('jakov')?.status).toBe('dead');
    expect(store.getRelationMap()?.nodes.map((n) => n.slug)).toEqual(['jakov', 'tomaso']);
    const dead = store.getCharacterBySlug('jakov');
    if (!dead) throw new Error('jakov missing');
    deskRemoveCharacter(store, 'jakov', dead.name);
    const map = store.getRelationMap();
    expect(map?.nodes.map((n) => n.id)).toEqual(['t']);
    expect(map?.edges).toEqual([]);
    store.close();
  });

  it('R022 deskExertion kills at Exertion 0 while Dying', () => {
    const store = demoStore();
    const jakov = store.getCharacterBySlug('jakov');
    if (!jakov) throw new Error('jakov missing');
    jakov.dying = true;
    jakov.exertion.current = 2;
    store.putCharacter(jakov);
    deskExertion(store, 'jakov', 0);
    const dead = store.getCharacterBySlug('jakov');
    expect(dead?.status).toBe('dead');
    expect(dead?.dying).toBe(false);
    expect(dead?.exertion.current).toBe(0);
    const tomaso = store.getCharacterBySlug('tomaso');
    if (!tomaso) throw new Error('tomaso missing');
    tomaso.dying = false;
    tomaso.exertion.current = 2;
    store.putCharacter(tomaso);
    deskExertion(store, 'tomaso', 0);
    const living = store.getCharacterBySlug('tomaso');
    expect(living?.status).toBe('active');
    expect(living?.dying).toBe(false);
    expect(living?.exertion.current).toBe(0);
    store.close();
  });

  it('sets text without spending words', () => {
    const store = demoStore();
    const before = store.getCharacterBySlug('caterina')!;
    const words = before.creation?.words ?? 0;
    deskEditCharacter(store, 'caterina', {
      concept: 'Keeps the quay.',
      whoWeSee: 'The one with the keys.',
      wordsDelta: 5,
    });
    const after = store.getCharacterBySlug('caterina')!;
    expect(after.concept).toBe('Keeps the quay.');
    expect(after.creation?.words ?? 0).toBe(words);
    store.close();
  });
});
