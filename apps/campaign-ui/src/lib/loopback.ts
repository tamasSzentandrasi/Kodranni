/** Desk routes must not be reachable via the live tunnel. */

const DESK_COOKIE = 'kod_desk';

function isTunnelledRequest(request: Request): boolean {
  const h = request.headers;
  return Boolean(
    h.get('cf-connecting-ip') ||
      h.get('cdn-loop') ||
      h.get('cf-ray') ||
      h.get('x-forwarded-host'),
  );
}

function requestHost(request: Request): string {
  const fromHeader = (request.headers.get('host') ?? '').toLowerCase().split(':')[0];
  if (fromHeader) return fromHeader;
  // Unit requests often omit Host. The URL host is this process; tunnel headers already failed closed.
  try {
    return new URL(request.url).hostname.toLowerCase();
  } catch {
    return '';
  }
}

export function isLocalDeskRequest(request: Request): boolean {
  if (isTunnelledRequest(request)) return false;
  const host = requestHost(request);
  return host === '127.0.0.1' || host === 'localhost' || host === '::1';
}

function cookieValue(header: string | null, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) return decodeURIComponent(rest.join('=') || '');
  }
  return undefined;
}

/**
 * Localhost is the Storyteller's machine. The face defaults to the desk.
 * `kod_desk=0` is the player face, for comparing the two on this machine.
 * A missing cookie is that face. It is not permission to write.
 * A tunnel and an archive stay the public hall, cookie or not.
 */
export function deskToolsOn(request: Request): boolean {
  if (request.headers.get('x-kodranni-archive') === '1') return false;
  if (!isLocalDeskRequest(request)) return false;
  return cookieValue(request.headers.get('cookie'), DESK_COOKIE) !== '0';
}

/** A write needs the explicit desk cookie. The four tunnel headers still fail closed. */
export function deskWriteOn(request: Request): boolean {
  if (request.headers.get('x-kodranni-archive') === '1') return false;
  if (!isLocalDeskRequest(request)) return false;
  return cookieValue(request.headers.get('cookie'), DESK_COOKIE) === '1';
}

function loopbackName(host: string): boolean {
  return host === 'localhost' || host === '127.0.0.1' || host === '::1';
}

function hostName(header: string): string | undefined {
  const raw = header.trim().toLowerCase();
  if (!raw) return undefined;
  if (raw.startsWith('[')) {
    const end = raw.indexOf(']');
    if (end < 0) return undefined;
    return raw.slice(1, end);
  }
  const colon = raw.lastIndexOf(':');
  return colon < 0 ? raw : raw.slice(0, colon);
}

function explicitPort(header: string): string | undefined {
  const raw = header.trim().toLowerCase();
  if (raw.startsWith('[')) {
    const end = raw.indexOf(']');
    if (end < 0) return undefined;
    const rest = raw.slice(end + 1);
    return rest.startsWith(':') ? rest.slice(1) : undefined;
  }
  const colon = raw.lastIndexOf(':');
  return colon < 0 ? undefined : raw.slice(colon + 1);
}

/**
 * The Node adapter rewrites request.url to http://localhost:<port> when
 * allowedDomains is empty. The browser Origin still names the Host it used.
 */
export function deskOriginOk(request: Request): boolean {
  const origin = request.headers.get('origin');
  if (!origin) return false;
  let originUrl: URL;
  try {
    originUrl = new URL(origin);
  } catch {
    return false;
  }
  if (originUrl.protocol !== 'http:' && originUrl.protocol !== 'https:') return false;
  if (!loopbackName(originUrl.hostname.toLowerCase())) return false;
  const header = request.headers.get('host') ?? '';
  const name = hostName(header) ?? new URL(request.url).hostname.toLowerCase();
  if (!loopbackName(name)) return false;
  const fallback = originUrl.protocol === 'https:' ? '443' : '80';
  const pagePort = explicitPort(header) || new URL(request.url).port || fallback;
  const originPort = originUrl.port || fallback;
  return originPort === pagePort;
}

export function deskCookieHeader(on: boolean): string {
  const value = on ? '1' : '0';
  return `${DESK_COOKIE}=${value}; Path=/; Max-Age=${60 * 60 * 24 * 30}; SameSite=Lax; HttpOnly`;
}

/** JSON/HTML refusal for a desk read. Null means the call may proceed. */
export function rejectUnlessDesk(request: Request): Response | null {
  if (!deskToolsOn(request)) return new Response('Not found', { status: 404 });
  return null;
}

/** Origin, then the explicit cookie. A missing cookie or a foreign Origin does not write. */
export function rejectDeskWrite(request: Request): Response | null {
  if (request.headers.get('x-kodranni-archive') === '1' || !isLocalDeskRequest(request)) {
    return new Response('Not found', { status: 404 });
  }
  if (!deskOriginOk(request)) {
    return new Response(JSON.stringify({ error: 'Invalid origin' }), {
      status: 403,
      headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
    });
  }
  if (cookieValue(request.headers.get('cookie'), DESK_COOKIE) !== '1') {
    return new Response('Not found', { status: 404 });
  }
  return null;
}

/** Set kod_desk=1 on a desk-face document so the next write has the cookie. */
export function deskWriteCookie(request: Request): string | null {
  if (request.method !== 'GET') return null;
  if (!deskToolsOn(request)) return null;
  if (cookieValue(request.headers.get('cookie'), DESK_COOKIE) === '1') return null;
  const path = new URL(request.url).pathname;
  if (path.startsWith('/api/')) return null;
  return deskCookieHeader(true);
}

/**
 * An archived hall may still read the public snapshot and the between-sessions
 * Session reading. Every other /api/ call stays refused.
 */
export function archiveAllowsApi(method: string, pathname: string): boolean {
  const read = method === 'GET' || method === 'HEAD';
  if (pathname === '/api/snapshot' || pathname.startsWith('/api/snapshot/')) return read;
  return read && (pathname === '/api/session' || pathname === '/api/session/');
}

export function isDeskPath(pathname: string): boolean {
  const p = pathname.endsWith('/') && pathname.length > 1 ? pathname.slice(0, -1) : pathname;
  return (
    p === '/api/desk' ||
    p.startsWith('/api/desk/') ||
    p === '/emissary' ||
    p.startsWith('/emissary/') ||
    p === '/operator' ||
    p.startsWith('/operator/') ||
    p === '/community/setup' ||
    p.startsWith('/community/setup/') ||
    p === '/setup' ||
    p.startsWith('/setup/')
  );
}
