// Cloudflare Pages Function: Allowlisted Official Finance CORS Proxy
// Strictly restricted to official Taiwan stock / US leads / FinMind endpoints.

const ALLOWED_HOSTS = new Set([
  'www.twse.com.tw',
  'openapi.twse.com.tw',
  'mis.twse.com.tw',
  'www.tpex.org.tw',
  'www.tdcc.com.tw',
  'smart.tdcc.com.tw',
  'query1.finance.yahoo.com',
  'query2.finance.yahoo.com',
  'api.finmindtrade.com'
]);

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type'
};

export async function onRequest(context) {
  if (context.request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  const reqUrl = new URL(context.request.url);
  const target = reqUrl.searchParams.get('url');
  if (!target) {
    return new Response(JSON.stringify({ ok: false, error: 'Missing url parameter' }), {
      status: 400,
      headers: { ...CORS_HEADERS, 'Content-Type': 'application/json; charset=utf-8' }
    });
  }

  let parsed;
  try {
    parsed = new URL(target);
  } catch {
    return new Response(JSON.stringify({ ok: false, error: 'Invalid URL' }), {
      status: 400,
      headers: { ...CORS_HEADERS, 'Content-Type': 'application/json; charset=utf-8' }
    });
  }

  if (parsed.protocol !== 'https:' || !ALLOWED_HOSTS.has(parsed.hostname)) {
    return new Response(JSON.stringify({ ok: false, error: 'Host not allowlisted' }), {
      status: 403,
      headers: { ...CORS_HEADERS, 'Content-Type': 'application/json; charset=utf-8' }
    });
  }

  try {
    const upstream = await fetch(parsed.toString(), {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; TWStock3LightRadar/9.1)',
        'Accept': 'application/json, text/plain, */*'
      }
    });
    const body = await upstream.arrayBuffer();
    const contentType = upstream.headers.get('Content-Type') || 'application/octet-stream';
    return new Response(body, {
      status: upstream.status,
      headers: {
        ...CORS_HEADERS,
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=30'
      }
    });
  } catch (err) {
    return new Response(JSON.stringify({ ok: false, error: String(err?.message || err) }), {
      status: 502,
      headers: { ...CORS_HEADERS, 'Content-Type': 'application/json; charset=utf-8' }
    });
  }
}
