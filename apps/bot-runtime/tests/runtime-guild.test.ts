import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

const seen = vi.hoisted(() => ({ guildId: '', playChannelId: '' }));

vi.mock('@kodranni/adapter-discord', () => ({
  createDiscordHttpAdapter: () => {
    throw new Error('http adapter');
  },
  createDiscordAdapter: (opts: { guildId: string; playChannelId?: string }) => {
    seen.guildId = opts.guildId;
    seen.playChannelId = opts.playChannelId ?? '';
    return {
      onInteraction: () => {},
      start: async () => {},
      stop: async () => {},
      sendCard: async () => {},
    };
  },
}));

import { startBotRuntime } from '../src/runtime.js';

const dirs: string[] = [];
const envKeys = [
  'KODRANNI_HOME',
  'KODRANNI_SECRETS_DIR',
  'KODRANNI_CAMPAIGN_SLUG',
  'KODRANNI_STORE_PATH',
  'DISCORD_BOT_TOKEN',
  'DISCORD_GUILD_ID',
  'DISCORD_PLAY_CHANNEL_ID',
  'DISCORD_STORYTELLER_ROLE_ID',
] as const;
const saved = new Map<string, string | undefined>();

afterEach(() => {
  for (const key of envKeys) {
    const value = saved.get(key);
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  saved.clear();
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('startBotRuntime', () => {
  it('passes a toml guild to the adapter when DISCORD_GUILD_ID is empty', async () => {
    for (const key of envKeys) saved.set(key, process.env[key]);
    const home = mkdtempSync(join(tmpdir(), 'kod-guild-'));
    dirs.push(home);
    const slug = 'guild-test';
    const storePath = join(home, 'c.sqlite');
    const campaign = join(home, 'campaigns', slug);
    mkdirSync(campaign, { recursive: true });
    mkdirSync(join(home, 'secrets'), { recursive: true });
    writeFileSync(
      join(campaign, 'campaign.toml'),
      [
        'schema = 1',
        `slug = "${slug}"`,
        'name = "Guild Test"',
        `store_path = "${storePath}"`,
        'discord_guild_id = "guild-from-toml"',
        'discord_play_channel_id = "channel-from-toml"',
      ].join('\n'),
    );
    process.env.KODRANNI_HOME = home;
    process.env.KODRANNI_SECRETS_DIR = join(home, 'secrets');
    process.env.KODRANNI_CAMPAIGN_SLUG = slug;
    process.env.KODRANNI_STORE_PATH = storePath;
    process.env.DISCORD_BOT_TOKEN = 'test-token';
    delete process.env.DISCORD_GUILD_ID;
    delete process.env.DISCORD_PLAY_CHANNEL_ID;
    delete process.env.DISCORD_STORYTELLER_ROLE_ID;

    const handle = await startBotRuntime({ mode: 'gateway' });
    expect(seen.guildId).toBe('guild-from-toml');
    expect(seen.playChannelId).toBe('channel-from-toml');
    await handle.stop();
  });
});
