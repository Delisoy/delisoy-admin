async function proxy(request: Request, context: { params: Promise<{ path: string[] }> }) {
  const { path } = await context.params;
  const url = new URL(`${process.env.API_URL ?? 'http://localhost:3001/api'}/${path.map(encodeURIComponent).join('/')}`);
  url.search = new URL(request.url).search;
  const headers = new Headers();
  for (const key of ['content-type','cookie','origin']) {
    const value = request.headers.get(key);
    if (value) headers.set(key,value);
  }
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
