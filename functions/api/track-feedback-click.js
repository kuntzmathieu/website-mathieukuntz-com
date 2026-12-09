import { nocodbPost } from './_lib.js';

const ALLOWED_ORIGINS = ['https://mathieukuntz.com', 'https://www.mathieukuntz.com'];
const ALLOWED_SOURCES = new Set(['site_banner', 'site_popup']);
const SCANS_TABLE = 'mbltmjjvru1zx0b';
const VISITOR_COOKIE = 'feedback_visitor';
const VISITOR_MAX_AGE = 365 * 24 * 60 * 60;

function parseCookies(header) {
  const out = {};
  for (const part of String(header || '').split(';')) {
    const index = part.indexOf('=');
    if (index === -1) continue;
    const key = part.slice(0, index).trim();
    if (!key) continue;
    const value = part.slice(index + 1).trim();
    try {
      out[key] = decodeURIComponent(value);
    } catch (e) {
      out[key] = value;
    }
  }
  return out;
}

function isBot(userAgent) {
  return /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|telegram|slack|discord|linkedin|twitterbot|embedly|pinterest|applebot|googlebot|bingbot|yandex|baidu|semrush|ahrefs|mj12|dotbot|petalbot|headless|phantom|selenium/i.test(userAgent);
}

export async function onRequestPost(context) {
  const { request, env } = context;
  const origin = request.headers.get('origin') || '';
  const referer = request.headers.get('referer') || '';

  if (origin && !ALLOWED_ORIGINS.includes(origin)) {
    return new Response(null, { status: 403 });
  }
  if (!origin && referer && !ALLOWED_ORIGINS.some((allowed) => referer.startsWith(allowed))) {
    return new Response(null, { status: 403 });
  }

  let body;
  try {
    body = await request.json();
  } catch (e) {
    return new Response(null, { status: 400 });
  }

  const source = String(body.source || '').toLowerCase();
  if (!ALLOWED_SOURCES.has(source)) {
    return new Response(null, { status: 400 });
  }

  const detail = String(body.detail || 'unknown').replace(/[^a-z0-9_-]/gi, '').slice(0, 60) || 'unknown';
  const cookies = parseCookies(request.headers.get('cookie'));
  const visitorId = cookies[VISITOR_COOKIE] || crypto.randomUUID();
  const isNewVisitor = !cookies[VISITOR_COOKIE];
  const userAgent = request.headers.get('user-agent') || '';
  const cf = request.cf || {};

  const logging = nocodbPost(env, env.NOCODB_TABLE_SCANS || SCANS_TABLE, {
    date_scan: new Date().toISOString(),
    source: `feedback_click_${detail}`,
    visitor_id: visitorId,
    is_new_visitor: isNewVisitor,
    pays: cf.country || '',
    ville: cf.city || '',
    region: cf.region || '',
    user_agent: userAgent.slice(0, 1000),
    referer: String(body.referrer || referer || '').slice(0, 500),
    langue: (request.headers.get('accept-language') || '').slice(0, 100),
    is_bot: isBot(userAgent),
    path: String(body.path || '').slice(0, 300),
    target: String(body.target || '/prince/feedback').slice(0, 300),
    campaign: 'prince_ge2026_feedback',
  }).catch(() => {});

  if (typeof context.waitUntil === 'function') {
    context.waitUntil(logging);
  } else {
    await logging;
  }

  const headers = new Headers({ 'Cache-Control': 'no-store' });
  if (isNewVisitor) {
    headers.append('Set-Cookie', `${VISITOR_COOKIE}=${visitorId}; Path=/; Max-Age=${VISITOR_MAX_AGE}; SameSite=Lax; Secure`);
  }
  return new Response(null, { status: 204, headers });
}
