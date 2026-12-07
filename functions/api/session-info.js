import { stripeRequest, nocodbGet, jsonResponse, errorResponse } from './_lib.js';

export async function onRequestGet({ request, env }) {
  try {
    const url = new URL(request.url);
    const sessionId = url.searchParams.get('session_id');
    if (!sessionId) return errorResponse('session_id manquant', 400);

    const session = await stripeRequest('GET', `/checkout/sessions/${sessionId}`, null, env.STRIPE_SECRET_KEY);
    let pending = { list: [] };
    if (env.NOCODB_TABLE_PENDING) {
      try {
        pending = await nocodbGet(env, env.NOCODB_TABLE_PENDING, {
          where: `(stripe_session_id,eq,${sessionId})`,
          limit: 1,
        });
      } catch (e) { pending = { list: [] }; }
    }
    const email = pending.list?.[0]?.email || session.customer_email || session.customer_details?.email || '';

    const response = jsonResponse({
      session_id: session.id,
      email,
      montant_total: session.amount_total / 100,
      devise: 'CHF',
      metadata: session.metadata || {},
      payment_status: session.payment_status,
    });
    response.headers.set('Cache-Control', 'no-store');
    return response;
  } catch (err) {
    return errorResponse(err.message, 500);
  }
}
