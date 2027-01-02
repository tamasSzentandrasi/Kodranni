import { defineMiddleware } from 'astro:middleware';
import { withArchiveScope } from './data/load';
import { archiveAllowsApi, deskToolsOn, deskWriteCookie, isDeskPath } from './lib/loopback';

export const onRequest = defineMiddleware(async (context, next) => {
  const archive = context.request.headers.get('x-kodranni-archive') === '1';
  const path = new URL(context.request.url).pathname;
  const faceToggle = path === '/api/desk/session' || path === '/api/desk/session/';
  if (isDeskPath(path) && !faceToggle && !deskToolsOn(context.request)) {
    return new Response('Not found', { status: 404 });
  }
  if (archive && path.startsWith('/api/') && !archiveAllowsApi(context.request.method, path)) {
    return new Response(JSON.stringify({ error: 'Archive is read-only' }), {
      status: 403,
      headers: { 'content-type': 'application/json' },
    });
  }
  const response = archive ? await withArchiveScope(() => next()) : await next();
  const cookie = deskWriteCookie(context.request);
  if (cookie) response.headers.append('set-cookie', cookie);
  return response;
});
