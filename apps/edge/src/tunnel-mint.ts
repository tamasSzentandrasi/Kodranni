interface MintEnv {
  CF_API_TOKEN?: string;
  CF_ACCOUNT_ID?: string;
  CF_ZONE_ID?: string;
}

export interface CampaignMeta {
  tunnelId?: string;
  originHost?: string;
  guildId?: string;
  channelId?: string;
  createdAt?: string;
  lastActivity?: string;
}

interface MintResult {
  origin: string;
  token: string;
  tunnelId: string;
  created: boolean;
}

const CF = 'https://api.cloudflare.com/client/v4';

export function originHostFor(campaign: string): string {
  return `origin-${campaign}.kodranni.com`;
}

/** Null clears the live origin. Any other value must be the tunnel this Worker mints. */
export function acceptedSessionOrigin(
  campaign: string,
  raw: string | null,
): { ok: true; origin: string } | { ok: false } {
  if (raw == null) return { ok: true, origin: '' };
  const expected = originHostFor(campaign);
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return { ok: false };
  }
  if (url.protocol !== 'https:') return { ok: false };
  if (url.username !== '' || url.password !== '') return { ok: false };
  if (url.port !== '' && url.port !== '443') return { ok: false };
  if (url.pathname !== '/' && url.pathname !== '') return { ok: false };
  if (url.search !== '' || url.hash !== '') return { ok: false };
  if (url.hostname !== expected) return { ok: false };
  return { ok: true, origin: `https://${expected}` };
}

/** A stored origin is fetched only when it is still that minted tunnel. */
export function mintedTunnelOrigin(campaign: string, stored: string): string | null {
  const accepted = acceptedSessionOrigin(campaign, stored);
  if (!accepted.ok || accepted.origin === '') return null;
  return accepted.origin;
}

const RESERVED_PUBLIC = new Set(['www', 'demo', 'play']);

/** Public player hostname. Null for reserved labels and the tunnel prefix. */
export function publicHostnameFor(campaign: string): string | null {
  const slug = campaign.trim().toLowerCase();
  if (!/^[a-z0-9-]{1,48}$/.test(slug)) return null;
  if (RESERVED_PUBLIC.has(slug) || slug.startsWith('origin-')) return null;
  return `${slug}.kodranni.com`;
}

type HostnameAttach = 'attached' | 'skipped' | 'failed';

interface HostnameAttachResult {
  result: HostnameAttach;
  /** Cloudflare's refusal, with long ids removed. Set only when result is failed. */
  detail?: string;
}

/**
 * Attach `<slug>.kodranni.com` to this Worker. Does not touch `origin-<slug>`.
 * Missing Cloudflare credentials skip. A refused name does not throw.
 */
export async function attachCampaignHostname(
  campaign: string,
  env: MintEnv,
  cfFetch: typeof fetch = fetch,
): Promise<HostnameAttachResult> {
  const host = publicHostnameFor(campaign);
  const token = env.CF_API_TOKEN?.trim();
  const account = env.CF_ACCOUNT_ID?.trim();
  const zone = env.CF_ZONE_ID?.trim();
  if (!host || !token || !account || !zone) return { result: 'skipped' };
  const headers = {
    authorization: `Bearer ${token}`,
    'content-type': 'application/json',
  };
  try {
    if (await hostnameAlreadyAttached(cfFetch, account, headers, host)) return { result: 'attached' };
  } catch {
    /* list failed; the attach below is the same name again if it is already there */
  }
  const bodies = [
    { hostname: host, service: 'kodranni-edge', environment: 'production', zone_id: zone },
    { hostname: host, service: 'kodranni-edge', zone_id: zone, enabled: true },
  ];
  let detail = 'attach failed';
  for (const body of bodies) {
    try {
      await cfJson(cfFetch, `${CF}/accounts/${account}/workers/domains`, {
        method: 'PUT',
        headers,
        body: JSON.stringify(body),
      });
      return { result: 'attached' };
    } catch (err) {
      detail = attachFailure(err);
    }
  }
  return { result: 'failed', detail };
}

function attachFailure(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  return msg.replace(/[0-9a-f]{16,}/gi, '[id]').slice(0, 180);
}

async function hostnameAlreadyAttached(
  cfFetch: typeof fetch,
  account: string,
  headers: Record<string, string>,
  host: string,
): Promise<boolean> {
  for (let page = 1; page <= 10; page++) {
    const res = await cfFetch(
      `${CF}/accounts/${account}/workers/domains?page=${page}&per_page=50`,
      { method: 'GET', headers },
    );
    const data = (await res.json().catch(() => ({}))) as {
      result?: { hostname?: string }[];
      success?: boolean;
      result_info?: { total_pages?: number };
    };
    if (!res.ok || data.success === false) throw new Error('cloudflare: list domains failed');
    const rows = Array.isArray(data.result) ? data.result : [];
    if (rows.some((row) => row?.hostname === host)) return true;
    const pages = data.result_info?.total_pages;
    if (rows.length < 50 || (pages != null && page >= pages)) return false;
  }
  return false;
}

export async function mintCampaignTunnel(
  campaign: string,
  env: MintEnv,
  meta: CampaignMeta,
  cfFetch: typeof fetch = fetch,
): Promise<MintResult> {
  const token = env.CF_API_TOKEN?.trim();
  const account = env.CF_ACCOUNT_ID?.trim();
  const zone = env.CF_ZONE_ID?.trim();
  if (!token || !account || !zone) {
    throw new Error('Worker missing CF_API_TOKEN / CF_ACCOUNT_ID / CF_ZONE_ID');
  }
  const headers = {
    authorization: `Bearer ${token}`,
    'content-type': 'application/json',
  };
  const host = originHostFor(campaign);
  let tunnelId = meta.tunnelId;
  let created = false;
  if (!tunnelId) {
    const createdRes = await cfJson(cfFetch, `${CF}/accounts/${account}/cfd_tunnel`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ name: `kodranni-${campaign}`, config_src: 'cloudflare' }),
    });
    const createdBody = createdRes.result;
    const createdId =
      createdBody && typeof createdBody === 'object' && !Array.isArray(createdBody)
        ? createdBody.id
        : undefined;
    tunnelId = String(createdId ?? '');
    if (!tunnelId) throw new Error('tunnel create returned no id');
    created = true;
  }
  await cfJson(cfFetch, `${CF}/accounts/${account}/cfd_tunnel/${tunnelId}/configurations`, {
    method: 'PUT',
    headers,
    body: JSON.stringify({
      config: {
        ingress: [
          {
            hostname: host,
            service: 'http://127.0.0.1:8742',
            originRequest: { httpHostHeader: 'localhost' },
          },
          { service: 'http_status:404' },
        ],
      },
    }),
  });
  await ensureOriginCname(cfFetch, zone, headers, host, `${tunnelId}.cfargotunnel.com`);
  const tokRes = await cfJson(cfFetch, `${CF}/accounts/${account}/cfd_tunnel/${tunnelId}/token`, {
    method: 'GET',
    headers,
  });
  const runToken = typeof tokRes.result === 'string' ? tokRes.result : '';
  if (!runToken) throw new Error('tunnel token missing');
  return { origin: `https://${host}`, token: runToken, tunnelId, created };
}

async function ensureOriginCname(
  cfFetch: typeof fetch,
  zone: string,
  headers: Record<string, string>,
  name: string,
  content: string,
): Promise<void> {
  const list = await cfJson(
    cfFetch,
    `${CF}/zones/${zone}/dns_records?type=CNAME&name=${encodeURIComponent(name)}`,
    { method: 'GET', headers },
  );
  const existing = Array.isArray(list.result) ? list.result[0] : undefined;
  if (existing?.id) {
    if (existing.content === content && existing.proxied) return;
    await cfJson(cfFetch, `${CF}/zones/${zone}/dns_records/${existing.id}`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ type: 'CNAME', name, content, proxied: true }),
    });
    return;
  }
  await cfJson(cfFetch, `${CF}/zones/${zone}/dns_records`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ type: 'CNAME', name, content, proxied: true }),
  });
}

async function cfJson(
  cfFetch: typeof fetch,
  url: string,
  init: RequestInit,
): Promise<{
  result?:
    | string
    | { id?: string; content?: string; proxied?: boolean }
    | { id?: string; content?: string; proxied?: boolean }[];
  success?: boolean;
  errors?: { message: string }[];
}> {
  const res = await cfFetch(url, init);
  const data = (await res.json().catch(() => ({}))) as {
    result?:
      | string
      | { id?: string; content?: string; proxied?: boolean }
      | { id?: string; content?: string; proxied?: boolean }[];
    success?: boolean;
    errors?: { message: string }[];
  };
  if (!res.ok || data.success === false) {
    const msg = data.errors?.map((e) => e.message).join('; ') || `HTTP ${res.status}`;
    throw new Error(`cloudflare: ${msg}`);
  }
  return data;
}
