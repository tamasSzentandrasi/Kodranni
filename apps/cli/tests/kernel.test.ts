import type { ChildProcess } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readLiveUrl, readSessionState, writeSessionState } from '@kodranni/store';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { campaignUiBuildStale, campaignUiEnv, parseBind, settleMintedTunnel } from '../src/kernel.js';

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

describe('campaignUiBuildStale', () => {
  function touch(path: string, ms: number) {
    const t = new Date(ms);
    utimesSync(path, t, t);
  }

  it('rebuilds a checkout whose sources are newer than dist', () => {
    const root = mkdtempSync(join(tmpdir(), 'kod-ui-stale-'));
    dirs.push(root);
    const src = join(root, 'apps/campaign-ui/src');
    const entry = join(root, 'apps/campaign-ui/dist/server/entry.mjs');
    mkdirSync(join(root, 'apps/campaign-ui/dist/server'), { recursive: true });
    mkdirSync(src, { recursive: true });
    writeFileSync(entry, 'old');
    writeFileSync(join(src, 'page.astro'), 'new');
    touch(entry, 1_000);
    touch(join(src, 'page.astro'), 2_000);
    expect(campaignUiBuildStale(root)).toBe(true);
    touch(join(src, 'page.astro'), 500);
    expect(campaignUiBuildStale(root)).toBe(false);
  });

  it('rebuilds when the bundled Fluxer adapter is newer than dist', () => {
    const root = mkdtempSync(join(tmpdir(), 'kod-ui-fluxer-'));
    dirs.push(root);
    const src = join(root, 'apps/campaign-ui/src');
    const entry = join(root, 'apps/campaign-ui/dist/server/entry.mjs');
    const adapter = join(root, 'adapters/fluxer/src/index.ts');
    mkdirSync(join(root, 'apps/campaign-ui/dist/server'), { recursive: true });
    mkdirSync(src, { recursive: true });
    mkdirSync(join(root, 'adapters/fluxer/src'), { recursive: true });
    writeFileSync(entry, 'old');
    writeFileSync(adapter, 'new');
    touch(entry, 1_000);
    touch(adapter, 2_000);
    expect(campaignUiBuildStale(root)).toBe(true);
  });

  it('keeps a packaged dist that has no campaign-ui sources', () => {
    const root = mkdtempSync(join(tmpdir(), 'kod-ui-pkg-'));
    dirs.push(root);
    const entry = join(root, 'apps/campaign-ui/dist/server/entry.mjs');
    mkdirSync(join(root, 'apps/campaign-ui/dist/server'), { recursive: true });
    writeFileSync(entry, 'built');
    expect(campaignUiBuildStale(root)).toBe(false);
  });
});

describe('parseBind', () => {
  it('splits host:port', () => {
    expect(parseBind('127.0.0.1:8742')).toEqual({ host: '127.0.0.1', port: 8742 });
  });

  it('forces loopback when bind is all-interfaces', () => {
    expect(parseBind('0.0.0.0:9000')).toEqual({ host: '127.0.0.1', port: 9000 });
  });
});

describe('settleMintedTunnel', () => {
  const slug = 'lantern-watch';
  let home = '';
  let savedHome: string | undefined;
  let killSpy: ReturnType<typeof vi.spyOn> | undefined;

  afterEach(() => {
    killSpy?.mockRestore();
    if (savedHome === undefined) delete process.env.KODRANNI_HOME;
    else process.env.KODRANNI_HOME = savedHome;
    if (home) rmSync(home, { recursive: true, force: true });
  });

  function child(): ChildProcess {
    return { pid: 55, kill() {} } as ChildProcess;
  }

  function begin(url: Promise<string>, clearOrigin: () => Promise<void> = async () => {}) {
    home = mkdtempSync(join(tmpdir(), 'kod-mint-'));
    savedHome = process.env.KODRANNI_HOME;
    process.env.KODRANNI_HOME = home;
    let dead = false;
    killSpy = vi.spyOn(process, 'kill').mockImplementation(((_pid, signal) => {
      if (signal === 0) {
        if (dead) throw Object.assign(new Error('esrch'), { code: 'ESRCH' });
        return true;
      }
      dead = true;
      return true;
    }) as typeof process.kill);
    return settleMintedTunnel({
      slug,
      startedAt: '2026-12-28T00:00:00.000Z',
      localUrl: 'http://127.0.0.1:8742',
      child: child(),
      url,
      clearOrigin,
    });
  }

  it('records the tunnel pid before the public URL', async () => {
    let resolveUrl: (url: string) => void = () => {};
    const url = new Promise<string>((resolve) => {
      resolveUrl = resolve;
    });
    const pending = begin(url);
    expect(readSessionState(slug)?.pids?.tunnel).toBe(55);
    expect(readSessionState(slug)?.liveUrl).toBe('http://127.0.0.1:8742');
    expect(readLiveUrl(slug)).toBeUndefined();
    resolveUrl('https://lantern-watch.kodranni.com');
    await expect(pending).resolves.toBe('up');
    expect(readLiveUrl(slug)).toBe('https://lantern-watch.kodranni.com');
    expect(readSessionState(slug)?.tunnel).toBe(true);
  });

  it('does not record the public URL after End Session takes the pid', async () => {
    let resolveUrl: (url: string) => void = () => {};
    const url = new Promise<string>((resolve) => {
      resolveUrl = resolve;
    });
    const pending = begin(url);
    writeSessionState(slug, {
      slug,
      localUrl: 'http://127.0.0.1:8742',
      liveUrl: 'http://127.0.0.1:8742',
      tunnel: false,
      pids: { live: 1 },
    });
    resolveUrl('https://lantern-watch.kodranni.com');
    await expect(pending).resolves.toBe('released');
    expect(readLiveUrl(slug)).toBeUndefined();
    expect(readSessionState(slug)?.tunnel).toBe(false);
    expect(readSessionState(slug)?.pids?.tunnel).toBeUndefined();
  });

  it('leaves a newer tunnel pid when the origin clear overlaps Go Live', async () => {
    let rejectUrl: (err: Error) => void = () => {};
    const url = new Promise<string>((_resolve, reject) => {
      rejectUrl = reject;
    });
    const clearOrigin = vi.fn(async () => {
      writeSessionState(slug, {
        slug,
        localUrl: 'http://127.0.0.1:8742',
        liveUrl: 'http://127.0.0.1:8742',
        tunnel: true,
        pids: { live: 1, tunnel: 77 },
      });
    });
    const pending = begin(url, clearOrigin);
    rejectUrl(new Error('token cloudflared exited early (code 1)'));
    await expect(pending).resolves.toBe('released');
    expect(clearOrigin).toHaveBeenCalledOnce();
    expect(readSessionState(slug)?.pids?.tunnel).toBe(77);
    expect(readSessionState(slug)?.tunnel).toBe(true);
  });

  it('clears the origin when cloudflared exits before ready', async () => {
    let rejectUrl: (err: Error) => void = () => {};
    const url = new Promise<string>((_resolve, reject) => {
      rejectUrl = reject;
    });
    const clearOrigin = vi.fn(async () => {});
    const pending = begin(url, clearOrigin);
    rejectUrl(new Error('token cloudflared exited early (code 1)'));
    await expect(pending).resolves.toBe('down');
    expect(clearOrigin).toHaveBeenCalledOnce();
    expect(readLiveUrl(slug)).toBe('http://127.0.0.1:8742');
    expect(readSessionState(slug)?.tunnel).toBe(false);
    expect(readSessionState(slug)?.lastError).toMatch(/exited early/);
  });
});

describe('campaignUiEnv', () => {
  it('strips the Discord bot token for the default HTTP path', () => {
    const home = mkdtempSync(join(tmpdir(), 'kod-ui-env-'));
    dirs.push(home);
    const env = campaignUiEnv(
      {
        DISCORD_BOT_TOKEN: 'secret-token',
        DISCORD_GUILD_ID: '1',
        KODRANNI_HOME: home,
      },
      {
        host: '127.0.0.1',
        port: 8742,
        storePath: '/tmp/x.sqlite',
        slug: 'vardmark',
        bot: true,
        edgeControlUrl: 'https://edge.test',
      },
    );
    expect(env.KODRANNI_DISCORD_HTTP).toBe('1');
    expect(env.DISCORD_BOT_TOKEN).toBeUndefined();
    expect(env.DISCORD_GUILD_ID).toBe('1');
    expect(env.KODRANNI_EDGE_CONTROL_URL).toBe('https://edge.test');
    expect(env.KODRANNI_EDGE_DEVICE_KEY).toBeTruthy();
  });

  it('mints a device key for the desk even when Discord HTTP is off', () => {
    const home = mkdtempSync(join(tmpdir(), 'kod-ui-env-'));
    dirs.push(home);
    const env = campaignUiEnv(
      { KODRANNI_HOME: home },
      {
        host: '127.0.0.1',
        port: 8742,
        storePath: '/tmp/x.sqlite',
        slug: 'vardmark',
        bot: false,
        edgeControlUrl: 'https://edge.test',
      },
    );
    expect(env.KODRANNI_EDGE_DEVICE_KEY).toBeTruthy();
    expect(env.KODRANNI_DISCORD_HTTP).toBeUndefined();
  });

  it('keeps the token for the gateway hatch', () => {
    const home = mkdtempSync(join(tmpdir(), 'kod-ui-env-'));
    dirs.push(home);
    const env = campaignUiEnv(
      {
        DISCORD_BOT_TOKEN: 'secret-token',
        KODRANNI_DISCORD_GATEWAY: '1',
        KODRANNI_HOME: home,
      },
      {
        host: '127.0.0.1',
        port: 8742,
        storePath: '/tmp/x.sqlite',
        slug: 'vardmark',
        bot: true,
      },
    );
    expect(env.KODRANNI_DISCORD_GATEWAY).toBe('1');
    expect(env.DISCORD_BOT_TOKEN).toBe('secret-token');
    expect(env.KODRANNI_DISCORD_HTTP).toBeUndefined();
  });
});
