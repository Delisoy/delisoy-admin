/**
 * Browsers only send state-changing requests here from our own pages. Checking that at the
 * proxy means any domain pointed at this app works without listing it in the API's CORS_ORIGINS:
 * the proxy forwards a fixed trusted origin (API_ORIGIN) instead of the browser's.
 */
function sameSiteRequest(request: Request) {
  if (request.headers.get('sec-fetch-site') === 'same-origin') return true;
  const origin = request.headers.get('origin');
  const host = (
    request.headers.get('x-forwarded-host') ?? request.headers.get('host') ?? ''
  )
    .split(',')[0]
    .trim();
  try {
    return !!origin && new URL(origin).host === host;
  } catch {
    return false;
  }
}

async function proxy(request: Request, context: { params: Promise<{ path: string[] }> }) {
  const { path } = await context.params;
  const url = new URL(`${process.env.API_URL ?? 'http://localhost:3001/api'}/${path.map(encodeURIComponent).join('/')}`);
  url.search = new URL(request.url).search;
  const unsafe = !['GET','HEAD','OPTIONS'].includes(request.method);
  if (unsafe && !sameSiteRequest(request)) return Response.json({error:{code:'FORBIDDEN',message:'Untrusted request origin.',details:[]}},{status:403});
  const headers = new Headers();
  for (const key of ['content-type','cookie']) {
    const value = request.headers.get(key);
    if (value) headers.set(key,value);
  }
  const forwardedOrigin =
    process.env.API_ORIGIN || request.headers.get('origin');
  if (unsafe && forwardedOrigin) headers.set('origin', forwardedOrigin);
  try {
    const response = await fetch(url,{method:request.method,headers,body:['GET','HEAD'].includes(request.method) ? undefined : await request.arrayBuffer(),cache:'no-store',redirect:'manual',signal:AbortSignal.timeout(20000)});
    const outgoing = new Headers({'Cache-Control':'no-store'});
    const contentType = response.headers.get('content-type');
    if (contentType) outgoing.set('content-type',contentType);
    outgoing.set('X-Content-Type-Options', 'nosniff');
    for (const cookie of response.headers.getSetCookie()) outgoing.append('set-cookie',cookie);
    return new Response(response.body,{status:response.status,headers:outgoing});
  } catch { return Response.json({error:{code:'API_UNAVAILABLE',message:'API unavailable. Check connection before retrying.',details:[]}},{status:503}); }
}
export { proxy as GET, proxy as POST, proxy as PUT, proxy as PATCH, proxy as DELETE };
