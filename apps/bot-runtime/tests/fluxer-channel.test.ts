import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { fluxerPlayChannelTaken } from '../src/fluxer-runtime.js';

describe('fluxerPlayChannelTaken', () => {
  let home = '';
  const prev = process.env.KODRANNI_HOME;

  afterEach(() => {
    if (prev === undefined) delete process.env.KODRANNI_HOME;
    else process.env.KODRANNI_HOME = prev;
    if (home) rmSync(home, { recursive: true, force: true });
  });

  it('names the other campaign that already uses the Fluxer play channel', async () => {
    home = mkdtempSync(join(tmpdir(), 'kod-flux-'));
    process.env.KODRANNI_HOME = home;
    const dir = join(home, 'campaigns', 'alpha');
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      join(dir, 'campaign.toml'),
      [
        'schema = 1',
        'slug = "alpha"',
        'name = "Alpha"',
        'fluxer_guild_id = "100000000000000111"',
        'fluxer_play_channel_id = "100000000000000222"',
        '',
      ].join('\n'),
      'utf8',
    );
    expect(
      await fluxerPlayChannelTaken('beta', '100000000000000111', '100000000000000222'),
    ).toBe('alpha');
    expect(
      await fluxerPlayChannelTaken('alpha', '100000000000000111', '100000000000000222'),
    ).toBeUndefined();
    expect(
      await fluxerPlayChannelTaken('beta', '100000000000000111', '100000000000000333'),
    ).toBeUndefined();
  });
});
