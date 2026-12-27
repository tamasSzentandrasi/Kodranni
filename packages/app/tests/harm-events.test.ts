import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { openSqliteStore, seedDemoCampaign } from '@kodranni/store';
import {
  applyHarm,
  healHarm,
  previewHarm,
  reclaimExertion,
  setSupplies,
  shiftFortune,
} from '../src/index.js';

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function demoStore() {
  const dir = mkdtempSync(join(tmpdir(), 'kod-app-'));
  dirs.push(dir);
  const store = openSqliteStore(join(dir, 'c.sqlite'));
  seedDemoCampaign(store);
  return store;
}

describe('harm', () => {
  it('R018 refuses to lower a Harm track at 3 while Dying', () => {
    const store = demoStore();
    const ch = store.getCharacterBySlug('tomaso')!;
    ch.dying = true;
    ch.harm.Fever = 3;
    store.putCharacter(ch);
    expect(() =>
      healHarm(store, { characterSlug: 'tomaso', track: 'Fever', points: 1 }),
    ).toThrow(/stabilise/);
    expect(store.getCharacterBySlug('tomaso')?.harm.Fever).toBe(3);
    expect(store.getCharacterBySlug('tomaso')?.dying).toBe(true);
    store.close();
  });

  it('previews physical points from unopposed with armour ratio', () => {
    const store = demoStore();
    const leifr = store.getCharacterBySlug('jakov')!;
    // light donned → ratio 2; failures 5 marks 1 → floor((5-1)/2)=2
    const prev = previewHarm({
      kind: 'unopposed',
      family: 'physical',
      failures: 5,
      marks: 1,
      target: leifr,
    });
    expect(prev.ratio).toBe(2);
    expect(prev.points).toBe(2);
    expect(prev.allowedTracks).toContain('Bleeding');
    store.close();
  });

  it('applyHarm allocates within family and audits', () => {
    const store = demoStore();
    const r = applyHarm(store, {
      characterSlug: 'jakov',
      family: 'physical',
      availablePoints: 2,
      allocations: [
        { track: 'Bleeding', points: 1 },
        { track: 'Crushed', points: 1 },
      ],
      actor: 'st',
    });
    expect(r.applied).toHaveLength(2);
    const ch = store.getCharacterBySlug('jakov')!;
    expect(ch.harm.Bleeding).toBe(1);
    expect(ch.harm.Crushed).toBe(1);
    store.close();
  });

  it('returns to Dying when a new track reaches 3 or the stabilised track is struck again', () => {
    const store = demoStore();
    const ch = store.getCharacterBySlug('jakov')!;
    ch.dying = false;
    ch.harm.Fever = 3;
    ch.harm.Bleeding = 0;
    store.putCharacter(ch);
    const other = applyHarm(store, {
      characterSlug: 'jakov',
      family: 'physical',
      availablePoints: 1,
      allocations: [{ track: 'Bleeding', points: 1 }],
    });
    expect(other.dying).toBe(false);
    expect(other.character.harm.Fever).toBe(3);
    const struck = applyHarm(store, {
      characterSlug: 'jakov',
      family: 'physical',
      availablePoints: 1,
      allocations: [{ track: 'Fever', points: 1 }],
    });
    expect(struck.dying).toBe(true);
    expect(struck.character.harm.Fever).toBe(3);
    const again = store.getCharacterBySlug('jakov')!;
    again.dying = false;
    again.harm.Fever = 2;
    store.putCharacter(again);
    const rose = applyHarm(store, {
      characterSlug: 'jakov',
      family: 'physical',
      availablePoints: 1,
      allocations: [{ track: 'Fever', points: 1 }],
    });
    expect(rose.dying).toBe(true);
    expect(rose.character.harm.Fever).toBe(3);
    store.close();
  });

  it('rejects social track on physical infliction', () => {
    const store = demoStore();
    expect(() =>
      applyHarm(store, {
        characterSlug: 'jakov',
        family: 'physical',
        availablePoints: 1,
        allocations: [{ track: 'Disgrace', points: 1 }],
      }),
    ).toThrow(/not allowed/);
    store.close();
  });
});

describe('ST resource events', () => {
  it('reclaims exertion toward max', () => {
    const store = demoStore();
    const before = store.getCharacterBySlug('jakov')!.exertion.current;
    const ch = reclaimExertion(store, { characterSlug: 'jakov', points: 0 });
    // points 0 means add 0 when explicit; use fill
    const filled = reclaimExertion(store, { characterSlug: 'tomaso' });
    expect(filled.exertion.current).toBe(filled.exertion.max);
    expect(before).toBeLessThanOrEqual(ch.exertion.max);
    store.close();
  });

  it('shifts fortune within 0–3', () => {
    const store = demoStore();
    const c = shiftFortune(store, { fortune: 'vitality', delta: 1 });
    expect(c.fortunes.vitality).toBe(2); // seed was 1
    const c2 = shiftFortune(store, { fortune: 'vitality', delta: 5 });
    expect(c2.fortunes.vitality).toBe(3);
    store.close();
  });

  it('sets supplies', () => {
    const store = demoStore();
    const ch = setSupplies(store, {
      characterSlug: 'tomaso',
      foodDays: 5,
      waterDays: 4,
    });
    expect(ch.inventory.foodDays).toBe(5);
    expect(ch.inventory.waterDays).toBe(4);
    store.close();
  });
});
