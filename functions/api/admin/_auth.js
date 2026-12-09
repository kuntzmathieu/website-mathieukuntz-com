import { errorResponse } from '../_lib.js';

function getAdminToken(request) {
  const auth = request.headers.get('Authorization') || '';
  if (auth.startsWith('Bearer ')) return auth.slice(7).trim();
  return request.headers.get('x-admin-token') || '';
}

function timingSafeEqual(a, b) {
  const left = String(a || '');
  const right = String(b || '');
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i++) diff |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return diff === 0;
}

async function hmacHex(secret, payload) {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload));
  return [...new Uint8Array(signature)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function verifyTempToken(token, secret) {
  if (!token || !secret) return false;
  const parts = String(token).split('.');
  if (parts.length !== 3 || parts[0] !== 'temp') return false;
  const exp = Number(parts[1]);
  if (!Number.isInteger(exp) || exp <= Math.floor(Date.now() / 1000)) return false;
  const expected = await hmacHex(secret, `temp.${parts[1]}`);
  return timingSafeEqual(parts[2], expected);
}

async function requireAdmin(request, env) {
  const expected = env.ADMIN_TOKEN || env.PRINCE_ADMIN_TOKEN || env.ADMIN_PASSWORD;
  const secret = env.PRINCE_ADMIN_TOKEN || env.ADMIN_TOKEN || env.ADMIN_PASSWORD;
  if (!expected && !secret) return errorResponse('ADMIN_TOKEN non configuré', 500);

  const token = getAdminToken(request);
  if (expected && timingSafeEqual(token, expected)) return null;
  if (await verifyTempToken(token, secret)) return null;
  return errorResponse('Accès refusé', 401);
}

export { requireAdmin };
