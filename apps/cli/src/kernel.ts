/**
 * Host kernel: production campaign-ui + session-only tunnel.
 * Discord HTTP runs inside campaign-ui (same BotContext as sqlite).
 */
import { type ChildProcess, spawnSync } from 'node:child_process';
import { createWriteStream, existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { registerEdgeCampaign, startEdgeSession } from '@kodranni/publish';
import { clearEdgeOrigin, publishEdgeArchive, publishSnapshotToEdge } from './edge-publish.js';
import type { CampaignConfig } from '@kodranni/store';
import {
  applyMachineDefaults,
  campaignRuntimeLogsDir,
  ensureCampaignRuntime,
  ensureEdgeDeviceKey,
  installNightHandler,
  PRODUCT_EDGE_CONTROL_URL,
  campaignPublicUrl,
  productPublicEdgeUrl,
  readLiveUrl,
  readSessionState,
  writeLiveUrl,
  writeSessionState,
} from '@kodranni/store';
import { waitForHttp } from './http.js';
import { notifySystemd } from './linux-notify.js';
import {
  closeNight,
  openNight,
  productionNightIo,
  runNightExclusive,
  stopTunnelPid,
  stopTunnelPidAndWait,
} from './night.js';
import {
  findCloudflared,
  startCloudflaredTokenTunnel,
} from './tunnel.js';

export function campaignUiEnv(
  base: NodeJS.ProcessEnv,
  opts: {
    host: string;
    port: number;
    storePath: string;
    slug: string;
    bot: boolean;
    edgeControlUrl?: string;
    publicBaseUrl?: string;
  },
): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    ...base,
    HOST: opts.host,
    PORT: String(opts.port),
    KODRANNI_STORE_PATH: opts.storePath,
    KODRANNI_CAMPAIGN_SLUG: opts.slug,
    ASTRO_NODE_LOGGING: 'disabled',
    NODE_OPTIONS: [base.NODE_OPTIONS, '--experimental-sqlite'].filter(Boolean).join(' '),
  };
  if (opts.edgeControlUrl) env.KODRANNI_EDGE_CONTROL_URL = opts.edgeControlUrl;
  if (opts.publicBaseUrl) {
    env.KODRANNI_PUBLIC_BASE_URL = opts.publicBaseUrl;
    env.KODRANNI_LIVE_BASE_URL = opts.publicBaseUrl;
  }
  env.KODRANNI_EDGE_DEVICE_KEY = ensureEdgeDeviceKey(env);
  if (opts.bot) {
    if (base.KODRANNI_DISCORD_GATEWAY === '1') {
      env.KODRANNI_DISCORD_GATEWAY = '1';
    } else {
      env.KODRANNI_DISCORD_HTTP = '1';
      delete env.DISCORD_BOT_TOKEN;
    }
  }
  return env;
}

export function parseBind(bind: string): { host: string; port: number } {
  const i = bind.lastIndexOf(':');
  if (i < 0) return { host: '127.0.0.1', port: 8742 };
  const host = bind.slice(0, i).trim() || '127.0.0.1';
  const port = Number(bind.slice(i + 1));
  return {
    host: host === '0.0.0.0' || host === '::' || host === 'true' ? '127.0.0.1' : host,
    port: Number.isFinite(port) ? port : 8742,
  };
}

function campaignUiEntry(repoRoot: string): string {
  return join(repoRoot, 'apps/campaign-ui/dist/server/entry.mjs');
}

const UI_SOURCE_DIRS = [
  'apps/campaign-ui/src',
  'apps/campaign-ui/public',
  'packages/hall-render/src',
  'packages/design',
  // The production hall bundles these. A workspace package stays in the bundle
  // even when vite ssr.external names it, so a newer file has to rebuild dist.
  'apps/bot-runtime/src',
  'adapters/discord/src',
  'adapters/fluxer/src',
  'packages/chat-port/src',
  'packages/chat-ui/src',
];

function treeNewerThan(path: string, builtMs: number): boolean {
  let st: ReturnType<typeof statSync> | undefined;
  try {
    st = statSync(path);
  } catch {
    return false;
  }
  if (st.isDirectory()) {
    for (const name of readdirSync(path)) {
      if (name === 'node_modules' || name === 'dist') continue;
      if (treeNewerThan(join(path, name), builtMs)) return true;
    }
    return false;
  }
  return st.isFile() && st.mtimeMs > builtMs;
}

/**
 * A checkout rebuilds when UI sources are newer than dist.
 * A packaged install has no campaign-ui src and keeps the dist it shipped with.
 */
export function campaignUiBuildStale(repoRoot: string): boolean {
  const entry = campaignUiEntry(repoRoot);
  const src = join(repoRoot, 'apps/campaign-ui/src');
  if (!existsSync(src)) return !existsSync(entry);
  if (!existsSync(entry)) return true;
  const builtMs = statSync(entry).mtimeMs;
  if (treeNewerThan(join(repoRoot, 'apps/campaign-ui/package.json'), builtMs)) return true;
  if (treeNewerThan(join(repoRoot, 'apps/campaign-ui/astro.config.mjs'), builtMs)) return true;
  return UI_SOURCE_DIRS.some((rel) => treeNewerThan(join(repoRoot, rel), builtMs));
}

function ensureCampaignUiBuilt(repoRoot: string): void {
  const entry = campaignUiEntry(repoRoot);
  if (existsSync(entry) && !campaignUiBuildStale(repoRoot)) return;
  const npmBin = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const r = spawnSync(npmBin, ['run', 'build:campaign-ui'], {
    cwd: repoRoot,
    stdio: 'inherit',
    env: process.env,
  });
  if (r.status !== 0 || !existsSync(entry)) {
    throw new Error(
      'campaign-ui production build missing. Run: npm run build:campaign-ui',
    );
  }
}

/** The public URL stays local until `url` resolves. The pid is stored first so End Session can kill this child. */
export async function settleMintedTunnel(opts: {
  slug: string;
  startedAt: string;
  localUrl: string;
  child: ChildProcess;
  url: Promise<string>;
  clearOrigin: () => Promise<void>;
}): Promise<'up' | 'down' | 'released'> {
  const tunnelPid = opts.child.pid;
  writeSessionState(opts.slug, {
    slug: opts.slug,
    startedAt: opts.startedAt,
    localUrl: opts.localUrl,
    liveUrl: opts.localUrl,
    tunnel: tunnelPid != null,
    pids: { live: process.pid, tunnel: tunnelPid },
  });
  const released = () => readSessionState(opts.slug)?.pids?.tunnel !== tunnelPid;
  try {
    const publicUrl = await opts.url;
    if (released()) {
      await stopTunnelPidAndWait(tunnelPid);
      return 'released';
    }
    writeLiveUrl(opts.slug, publicUrl);
    writeSessionState(opts.slug, {
      slug: opts.slug,
      startedAt: opts.startedAt,
      localUrl: opts.localUrl,
      liveUrl: publicUrl,
      tunnel: true,
      pids: { live: process.pid, tunnel: tunnelPid },
    });
    return 'up';
  } catch (e) {
    const failure = e instanceof Error ? e.message : String(e);
    return runNightExclusive(async () => {
      if (released()) return 'released';
      await stopTunnelPidAndWait(tunnelPid);
      if (released()) return 'released';
      try {
        await opts.clearOrigin();
      } catch (clearErr) {
        console.error(`  edge: ${clearErr instanceof Error ? clearErr.message : clearErr}`);
      }
      if (released()) return 'released';
      writeLiveUrl(opts.slug, opts.localUrl);
      writeSessionState(opts.slug, {
        slug: opts.slug,
        startedAt: opts.startedAt,
        localUrl: opts.localUrl,
        liveUrl: opts.localUrl,
        tunnel: false,
        pids: { live: process.pid },
        lastError: failure,
      });
      return 'down';
    });
  }
}

function killChild(child: ChildProcess | undefined): void {
  if (!child || child.pid == null) return;
  try {
    process.kill(-child.pid, 'SIGTERM');
  } catch {
    try {
      child.kill('SIGTERM');
    } catch {
      /* already dead */
    }
  }
}

export async function runLiveKernel(opts: {
  slug: string;
  cfg: CampaignConfig;
  repoRoot: string;
  tunnel: boolean;
  bot: boolean;
  /** Local table: hall on loopback, no tunnel, Ctrl+C does not publish. */
  desk?: boolean;
}): Promise<void> {
  const { slug, repoRoot, tunnel, bot, desk = false } = opts;
  const cfg = applyMachineDefaults(opts.cfg);
  ensureCampaignRuntime(slug);
  const logsDir = campaignRuntimeLogsDir(slug);
  const { host, port } = parseBind(cfg.liveBind);
  const localUrl = `http://${host}:${port}`;
  const communityUrl = `${localUrl}/community/`;
  const startedAt = new Date().toISOString();
  const playerHost = productPublicEdgeUrl(slug);
  const edgeControl =
    cfg.edgeControlUrl ??
    process.env.KODRANNI_EDGE_CONTROL_URL?.trim() ??
    PRODUCT_EDGE_CONTROL_URL;

  writeLiveUrl(slug, localUrl);
  writeSessionState(slug, {
    slug,
    startedAt,
    localUrl,
    liveUrl: localUrl,
    tunnel: false,
    pids: { live: process.pid },
  });

  console.log(desk ? `Desk for ${cfg.name} (${cfg.slug})` : `Live table for ${cfg.name} (${cfg.slug})`);
  console.log(`  store: ${cfg.storePath}`);
  console.log(`  local: ${localUrl}/community/`);
  console.log(`  public: ${campaignPublicUrl(slug)}`);

  ensureCampaignUiBuilt(repoRoot);
  const entry = campaignUiEntry(repoRoot);
  const liveLogPath = join(logsDir, 'live.log');
  const liveLog = createWriteStream(liveLogPath, { flags: 'a' });
  liveLog.write(`\n--- ${desk ? 'desk' : 'live'} start ${startedAt} ---\n`);

  const env = campaignUiEnv(process.env, {
    host,
    port,
    storePath: cfg.storePath,
    slug: cfg.slug,
    bot: desk ? false : bot,
    edgeControlUrl: edgeControl,
    publicBaseUrl: playerHost,
  });
  for (const [k, v] of Object.entries(env)) {
    if (k === 'NODE_OPTIONS') continue;
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }

  let tunnelChild: ChildProcess | undefined;
  const shutdown = () => {
    killChild(tunnelChild);
    stopTunnelPid(readSessionState(slug)?.pids?.tunnel, tunnelChild?.pid);
  };
  installNightHandler(async (op) => {
    const io = productionNightIo(localUrl);
    if (op === 'end') {
      await closeNight(slug, cfg, io);
      return { ok: true };
    }
    const opened = await openNight(slug, cfg, io);
    return { ok: true, already: opened.already };
  });
  let stopping = false;
  const graceful = async () => {
    if (stopping) return;
    stopping = true;
    if (!desk) {
      console.log('\n  publishing archive to the edge…');
      try {
        await publishEdgeArchive(slug, cfg, localUrl);
      } catch (e) {
        console.error(`  archive: ${e instanceof Error ? e.message : e}`);
      }
    }
    shutdown();
    writeLiveUrl(slug, localUrl);
    writeSessionState(slug, {
      slug,
      startedAt,
      localUrl,
      liveUrl: localUrl,
      tunnel: false,
    });
    liveLog.end();
    process.exit(0);
  };
  process.on('SIGINT', () => void graceful());
  process.on('SIGTERM', () => void graceful());

  try {
    await import(pathToFileURL(entry).href);
  } catch (e) {
    liveLog.write(`\n--- import failed: ${e instanceof Error ? e.message : e} ---\n`);
    liveLog.end();
    throw e;
  }

  try {
    const registered = await registerEdgeCampaign({
      edgeUrl: edgeControl,
      campaignId: slug,
      deviceKey: ensureEdgeDeviceKey(),
    });
    if (registered.hostname === 'failed') {
      const why = registered.detail ? ` (${registered.detail})` : '';
      console.error(`  edge: public name was not attached${why}`);
    }
  } catch (e) {
    console.error(`  edge register: ${e instanceof Error ? e.message : e}`);
  }

  console.log('  waiting for local UI (production)…');
  await waitForHttp(communityUrl, { timeoutMs: 90_000 });
  console.log('  local UI ready');
  notifySystemd('READY=1');

  writeSessionState(slug, {
    slug,
    startedAt,
    localUrl,
    liveUrl: localUrl,
    tunnel: false,
    pids: { live: process.pid },
  });

  if (tunnel && !desk) {
    const bin = await findCloudflared();
    const edgeUrl = edgeControl;
    if (!bin) {
      console.error(
        'cloudflared not found on PATH.\n' +
          '  Local UI is running; install cloudflared and re-run start.',
      );
    } else if (!edgeUrl) {
      console.error('  tunnel: skipped — set edge_control_url so the Worker can mint a token.');
    } else {
      const tunnelLog = join(logsDir, 'tunnel.log');
      console.log(`  tunnel: minting from edge (${edgeUrl})…`);
      let mintedOrigin = false;
      try {
        await publishSnapshotToEdge(slug, cfg);
        const minted = await startEdgeSession({
          edgeUrl,
          campaignId: slug,
          deviceKey: ensureEdgeDeviceKey(),
          guildId: process.env.DISCORD_GUILD_ID?.trim(),
          channelId: process.env.DISCORD_PLAY_CHANNEL_ID?.trim(),
        });
        mintedOrigin = true;
        const t = await startCloudflaredTokenTunnel({
          cloudflaredBin: bin,
          token: minted.token,
          logPath: tunnelLog,
          publicUrl: playerHost,
        });
        tunnelChild = t.child;
        const outcome = await settleMintedTunnel({
          slug,
          startedAt,
          localUrl,
          child: t.child,
          url: t.url,
          clearOrigin: () => clearEdgeOrigin(slug, cfg),
        });
        if (outcome === 'up') {
          console.log(`  public: ${readLiveUrl(slug)}`);
          console.log(`  origin: ${minted.origin} (Worker only)`);
          console.log(`  log:    ${tunnelLog}`);
        } else {
          tunnelChild = undefined;
          if (outcome === 'down') {
            console.error(
              `  tunnel failed: ${readSessionState(slug)?.lastError ?? 'cloudflared did not stay up'}\n` +
                '  Desk still running locally.',
            );
          }
        }
      } catch (e) {
        const ownerPid = tunnelChild?.pid;
        const failure = e instanceof Error ? e.message : String(e);
        await runNightExclusive(async () => {
          const taken = () => {
            const current = readSessionState(slug)?.pids?.tunnel;
            return current != null && current !== ownerPid;
          };
          if (taken()) return;
          await stopTunnelPidAndWait(ownerPid);
          if (taken()) return;
          if (mintedOrigin) {
            try {
              await clearEdgeOrigin(slug, cfg);
            } catch (clearErr) {
              console.error(`  edge: ${clearErr instanceof Error ? clearErr.message : clearErr}`);
            }
            if (taken()) return;
          }
          writeLiveUrl(slug, localUrl);
          writeSessionState(slug, {
            slug,
            startedAt,
            localUrl,
            liveUrl: localUrl,
            tunnel: false,
            pids: { live: process.pid },
            lastError: failure,
          });
        });
        tunnelChild = undefined;
        console.error(
          `  tunnel failed: ${failure}\n` +
            '  Desk still running locally.',
        );
      }
    }
  }

  if (bot && !desk) {
    const liveUrlNow = readLiveUrl(slug) ?? localUrl;
    const prev = readSessionState(slug);
    writeSessionState(slug, {
      slug,
      startedAt,
      localUrl,
      liveUrl: liveUrlNow,
      tunnel: Boolean(prev?.tunnel),
      pids: {
        live: process.pid,
        tunnel: tunnelChild?.pid ?? prev?.pids?.tunnel,
        bot: process.pid,
      },
    });
    try {
      const boot = await fetch(`${localUrl}/internal/discord/boot`, {
        method: 'GET',
        headers: { origin: localUrl, accept: 'application/json' },
        signal: AbortSignal.timeout(15_000),
      });
      if (!boot.ok) {
        const text = await boot.text().catch(() => '');
        throw new Error(`HTTP ${boot.status} ${text.slice(0, 120)}`);
      }
      console.log('  bot: HTTP interactions in campaign-ui (no bot token on the host)');
    } catch (e) {
      console.error(`  bot: ${e instanceof Error ? e.message : e}`);
    }
  }

  await new Promise(() => {
    /* run until SIGINT / SIGTERM */
  });
}
