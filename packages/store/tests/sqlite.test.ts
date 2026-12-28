import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it } from 'vitest';
import { emptyCommunity, openSqliteStore } from '../src/sqlite.js';
import { DEMO_ROSTER, demoCharactersPresent, seedDemoCampaign } from '../src/seed.js';
import { parseCampaignToml, serializeCampaignToml } from '../src/campaign-toml.js';
import { publicSnapshotViolations } from '../src/redact.js';
import { applyPublicSnapshot, refusedCampaignSlug, slugFromCampaignName } from '../src/snapshot.js';

const dirs: string[] = [];

afterEach(() => {
  for (const d of dirs.splice(0)) {
    try {
      rmSync(d, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  }
});

describe('sqlite store', () => {
  it('second seed restores a deleted slug and keeps vitality', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kodranni-store-'));
    dirs.push(dir);
    const store = openSqliteStore(join(dir, 'community.sqlite'));
    seedDemoCampaign(store);
    store.deleteCharacter('vito');
    const community = store.getCommunity();
    community.fortunes.vitality = 0;
    store.putCommunity(community);
    seedDemoCampaign(store);
    expect(store.getCharacterBySlug('vito')).toBeDefined();
    expect(store.getCommunity().fortunes.vitality).toBe(0);
    const again = seedDemoCampaign(store);
    expect(again.character.id).toBe(store.getCharacterBySlug('tomaso')?.id);
    expect(store.getCharacterById(again.character.id)?.slug).toBe('tomaso');
    store.close();
  });

  it('second seed writes the hall when the community row has no demo characters', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kodranni-store-'));
    dirs.push(dir);
    const store = openSqliteStore(join(dir, 'community.sqlite'));
    store.putCommunity(emptyCommunity('custom', 'Custom'));
    seedDemoCampaign(store);
    expect(store.getCharacterBySlug('tomaso')).toBeDefined();
    expect(store.getCommunity().slug).toBe('aspalath');
    expect((store.getCommunity().placements ?? []).length).toBeGreaterThan(0);
    store.close();
  });

  it('migrates, seeds, and redacts public snapshot without members', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kodranni-store-'));
    dirs.push(dir);
    const path = join(dir, 'community.sqlite');
    const store = openSqliteStore(path);
    seedDemoCampaign(store);
    const torvaldRec = store.getCharacterBySlug('tomaso')!;
    store.putCharacter({
      ...torvaldRec,
      player: {
        platform: 'discord',
        displayName: 'Torvald',
        accountId: '123456789012345678',
      },
      initiator: {
        platform: 'discord',
        displayName: 'Torvald',
        accountId: '123456789012345678',
      },
    });
    store.putMember({
      platform: 'discord',
      accountId: '123456789012345678',
      characterId: torvaldRec.id,
      role: 'player',
    });

    const snap = store.toPublicSnapshot();
    expect(snap.community.slug).toBe('aspalath');
    expect('pendingMoves' in snap.community).toBe(false);
    expect('fortuneMeta' in snap.community).toBe(false);
    expect('fortunesFoundedAt' in snap.community).toBe(false);
    expect(snap.characters.length).toBeGreaterThanOrEqual(1);
    const torvald = snap.characters.find((c) => c.slug === 'tomaso')!;
    expect(torvald.name).toBe('Tomaso Fero');
    // max(Str2,Dex2)+Int3+Auth1 = 6; Exertion max Res2+Con2+Cha1 = 5
    expect(torvald.echoCapacity).toBe(6);
    expect(torvald.exertion.max).toBe(5);
    expect(torvald.echoCapacity).not.toBe(torvald.exertion.max);
    const leifr = snap.characters.find((c) => c.slug === 'jakov')!;
    // max(3,2)+2+2 = 7; Exertion max 2+2+1 = 5; echoes 2+1+2 = 5
    expect(leifr.echoCapacity).toBe(7);
    expect(leifr.exertion.max).toBe(5);
    expect(leifr.echoWeight).toBe(5);
    const json = JSON.stringify(snap);
    expect(json).not.toContain('123456789012345678');
    expect(json).not.toContain('demo-discord-jakov');
    expect(snap.characters.every((c) => !c.initiator && !c.player?.accountId)).toBe(true);
    expect(store.listMembers()).toHaveLength(1);
    expect(publicSnapshotViolations(snap)).toEqual([]);
    const leaked = structuredClone(snap);
    leaked.community.notebook = 'the well runs low';
    Object.assign(leaked.community, {
      table_state: { marker: 4 },
      tide: { open: true },
    });
    expect(publicSnapshotViolations(leaked)).toEqual([
      'community.notebook',
      'community.table_state',
      'community.tide',
    ]);

    // idempotent client event
    const a = store.appendEvent({
      type: 'Test',
      clientEventId: 'same',
      payload: { n: 1 },
    });
    const b = store.appendEvent({
      type: 'Test',
      clientEventId: 'same',
      payload: { n: 2 },
    });
    expect(a.id).toBe(b.id);

    store.close();
    const again = openSqliteStore(path);
    expect(again.getCharacterBySlug('tomaso')?.exertion.current).toBe(4);
    again.close();
  });

  it('keeps drafts in listCharacters but omits them from the public snapshot', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kodranni-store-'));
    dirs.push(dir);
    const store = openSqliteStore(join(dir, 'community.sqlite'));
    seedDemoCampaign(store);
    const torvald = store.getCharacterBySlug('tomaso')!;
    store.putCharacter({
      ...torvald,
      id: 'draft-1',
      slug: 'mara-reed',
      name: 'Mara Reed',
      status: 'draft',
    });
    expect(store.listCharacters().some((c) => c.slug === 'mara-reed')).toBe(true);
    expect(store.toPublicSnapshot().characters.some((c) => c.slug === 'mara-reed')).toBe(
      false,
    );
    store.close();
  });

  it('emptyCommunity is unfounded Steady 2', () => {
    const c = emptyCommunity('vardmark', 'The Vardmark');
    expect(c.fortunes).toEqual({
      vitality: 2,
      cohesion: 2,
      surplus: 2,
      standing: 2,
      tradition: 2,
    });
    expect(c.fortunesFoundedAt).toBeUndefined();
  });

  it('normalizes missing pendingMoves and fortuneMeta', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kodranni-store-'));
    dirs.push(dir);
    const path = join(dir, 'community.sqlite');
    const store = openSqliteStore(path);
    seedDemoCampaign(store);
    store.close();

    const db = new DatabaseSync(path);
    const row = db.prepare(`SELECT data FROM community WHERE id = 'main'`).get() as {
      data: string;
    };
    const data = JSON.parse(row.data) as Record<string, unknown>;
    delete data.pendingMoves;
    delete data.fortuneMeta;
    delete data.fortunesFoundedAt;
    db.prepare(`UPDATE community SET data = ? WHERE id = 'main'`).run(JSON.stringify(data));
    db.close();

    const again = openSqliteStore(path);
    const c = again.getCommunity();
    expect(c.pendingMoves).toBeUndefined();
    expect('pendingMoves' in c).toBe(false);
    expect(c.fortuneMeta).toEqual({});
    expect(c.fortunesFoundedAt).toBeUndefined();
    again.close();
  });

  it('strips pendingMoves, fortuneMeta, and fortunesFoundedAt from the public snapshot', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kodranni-store-'));
    dirs.push(dir);
    const store = openSqliteStore(join(dir, 'community.sqlite'));
    seedDemoCampaign(store);
    const community = store.getCommunity();
    community.fortunesFoundedAt = '2026-08-01T12:00:00.000Z';
    community.fortuneMeta = {
      vitality: { at: '2026-08-01T12:00:00.000Z', source: 'founding' },
      cohesion: { at: '2026-08-12T09:00:00.000Z', source: 'st', note: 'winter' },
    };
    community.pendingMoves = [
      {
        id: 'mv-1',
        name: 'Mara',
        axis: 'Arms',
        fromTier: 'Trusted',
        toTier: 'Honoured',
        requestedBy: 'Leifr',
      },
    ];
    store.putCommunity(community);

    const live = store.getCommunity();
    expect(live.fortunesFoundedAt).toBe('2026-08-01T12:00:00.000Z');
    expect(live.fortuneMeta?.cohesion?.source).toBe('st');
    expect(live.pendingMoves).toBeUndefined();
    expect('pendingMoves' in live).toBe(false);

    const snap = store.toPublicSnapshot();
    expect(snap.community.fortunesFoundedAt).toBeUndefined();
    expect(snap.community.fortuneMeta).toBeUndefined();
    expect(snap.community.pendingMoves).toBeUndefined();
    expect('fortunesFoundedAt' in snap.community).toBe(false);
    expect('fortuneMeta' in snap.community).toBe(false);
    expect('pendingMoves' in snap.community).toBe(false);
    const json = JSON.stringify(snap.community);
    expect(json).not.toContain('fortunesFoundedAt');
    expect(json).not.toContain('fortuneMeta');
    expect(json).not.toContain('pendingMoves');
    store.close();
  });

  it('repopulates a campaign from a public snapshot under a new campaign slug', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kodranni-store-'));
    dirs.push(dir);
    const src = openSqliteStore(join(dir, 'src.sqlite'));
    seedDemoCampaign(src, 'vardmark', 'The Vardmark');
    const snap = src.toPublicSnapshot();
    src.close();

    const dest = openSqliteStore(join(dir, 'dest.sqlite'));
    dest.putCommunity(emptyCommunity('ash-hill', 'placeholder'));
    applyPublicSnapshot(dest, snap, 'ash-hill');
    const c = dest.getCommunity();
    expect(c.slug).toBe('ash-hill');
    expect(c.name).toBe('The Vardmark');
    expect(dest.getCharacterBySlug('tomaso')?.name).toMatch(/Tomaso/i);
    expect(dest.listCharacters().some((ch) => ch.status === 'draft')).toBe(false);
    dest.close();
  });
});

describe('slugFromCampaignName', () => {
  it('turns a campaign title into a slug', () => {
    expect(slugFromCampaignName('Aspalath, after the night the knife missed')).toBe(
      'aspalath-after-the-night-the-knife-missed',
    );
    expect(slugFromCampaignName('  Vardmark  ')).toBe('vardmark');
    expect(refusedCampaignSlug('demo')).toBe(true);
    expect(refusedCampaignSlug('origin-aspalath')).toBe(true);
    expect(refusedCampaignSlug('aspalath')).toBe(false);
  });

  it('R067 refuses a reserved slug and a slug that is already used', () => {
    expect(refusedCampaignSlug('www')).toBe(true);
    expect(refusedCampaignSlug('demo')).toBe(true);
    expect(refusedCampaignSlug('play')).toBe(true);
    expect(refusedCampaignSlug('origin-harbor')).toBe(true);
    expect(refusedCampaignSlug('harbor-bell', ['harbor-bell'])).toBe(true);
    expect(refusedCampaignSlug('harbor-bell', ['Harbor-Bell'])).toBe(true);
    expect(refusedCampaignSlug('harbor-bell', ['other'])).toBe(false);
    expect(refusedCampaignSlug('harbor-bell')).toBe(false);
  });
});

describe('campaign.toml', () => {
  it('round-trips fixed keys', () => {
    const text = serializeCampaignToml({
      schema: 1,
      slug: 'vardmark',
      name: 'The Vardmark at Kelarn’s Bend',
      storePath: '/tmp/x.sqlite',
      liveBind: '127.0.0.1:8742',
      liveBaseUrl: 'http://127.0.0.1:8742',
      publishDebounceMs: 45000,
      platforms: ['discord', 'fluxer'],
    });
    const cfg = parseCampaignToml(text);
    expect(cfg.slug).toBe('vardmark');
    expect(cfg.platforms).toEqual(['discord', 'fluxer']);
    expect(cfg.storePath).toBe('/tmp/x.sqlite');
  });

  it('round-trips named tunnel keys', () => {
    const text = serializeCampaignToml({
      schema: 1,
      slug: 'vardmark',
      name: 'Test',
      storePath: '/tmp/x.sqlite',
      liveBind: '127.0.0.1:8742',
      liveBaseUrl: 'https://live.example.com',
      publishDebounceMs: 45000,
      platforms: [],
      tunnelMode: 'named',
      tunnelHostname: 'https://live.example.com',
      cloudflareTunnelToken: 'tok',
    });
    const cfg = parseCampaignToml(text);
    expect(cfg.tunnelMode).toBe('named');
    expect(cfg.tunnelHostname).toBe('https://live.example.com');
    expect(cfg.cloudflareTunnelToken).toBe('tok');
  });

  it('keeps a stored Trait list on the next read', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kodranni-store-'));
    dirs.push(dir);
    const store = openSqliteStore(join(dir, 'community.sqlite'));
    seedDemoCampaign(store);
    const orsa = store.getCharacterBySlug('orsa')!;
    store.putCharacter({
      ...orsa,
      traits: [{ name: 'Sister’s ring', note: 'Isotta’s marriage-band.' }],
    });
    expect(store.getCharacterBySlug('orsa')!.traits).toEqual([
      { name: 'Sister’s ring', note: 'Isotta’s marriage-band.' },
    ]);
    store.putCharacter({
      ...store.getCharacterBySlug('orsa')!,
      traits: [{ name: 'Literate', note: 'a note the seed does not carry' }],
    });
    const restored = store.getCharacterBySlug('orsa')!;
    expect(restored.traits).toEqual([
      { name: 'Literate', note: 'a note the seed does not carry' },
    ]);
    const tomaso = store.getCharacterBySlug('tomaso');
    if (!tomaso) throw new Error('tomaso missing');
    store.putCharacter({
      ...tomaso,
      traits: [{ name: 'Millwright' }],
    });
    expect(store.getCharacterBySlug('tomaso')?.traits).toEqual([{ name: 'Millwright' }]);
    store.close();
  });

  it('fills demo item icons on stores seeded before wells had pictures', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kodranni-store-'));
    dirs.push(dir);
    const store = openSqliteStore(join(dir, 'community.sqlite'));
    seedDemoCampaign(store);
    const tomaso = store.getCharacterBySlug('tomaso')!;
    store.putCharacter({
      ...tomaso,
      inventory: {
        ...tomaso.inventory,
        items: tomaso.inventory.items.map(({ name, note }) => ({ name, note })),
      },
    });
    const loaded = store.getCharacterBySlug('tomaso')!;
    expect(loaded.inventory.items.map((i) => i.icon)).toEqual([
      '/demo-items/adze.png',
      '/demo-items/screw-jack.png',
    ]);
    store.close();
  });

  it('reports when the demo roster is already in the store', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kodranni-store-'));
    dirs.push(dir);
    const store = openSqliteStore(join(dir, 'community.sqlite'));
    expect(demoCharactersPresent(store)).toBe(false);
    seedDemoCampaign(store);
    expect([...DEMO_ROSTER]).toEqual([
      'agnese',
      'caterina',
      'duje',
      'lovro',
      'jakov',
      'luca',
      'mara',
      'marino',
      'matteo',
      'niccolo',
      'orsa',
      'paolo',
      'piero',
      'tomaso',
      'vito',
    ]);
    expect(demoCharactersPresent(store)).toBe(true);
    store.deleteCharacter('vito');
    expect(demoCharactersPresent(store)).toBe(false);
    store.close();
  });

  it('close is idempotent', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kodranni-store-'));
    dirs.push(dir);
    const store = openSqliteStore(join(dir, 'community.sqlite'));
    seedDemoCampaign(store);
    store.close();
    expect(() => store.close()).not.toThrow();
  });
});
