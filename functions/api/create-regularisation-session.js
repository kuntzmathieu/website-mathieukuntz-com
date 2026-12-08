import { stripeRequest, jsonResponse, errorResponse } from './_lib.js';
import {
  verifyRegularisationToken,
  fetchOrderContext,
  validateChanges,
  applyRegularisation,
  markPendingPayment,
  differenceFor,
  changeIsNeeded,
} from './_regularisation.js';

export async function onRequestPost({ request, env }) {
  try {
    const body = await request.json();
    const orderIds = await verifyRegularisationToken(body.token, env.PRINCE_ADMIN_TOKEN);
    if (!orderIds) return errorResponse('Lien invalide ou expiré', 401);

    const context = await fetchOrderContext(env, orderIds);
    const validated = validateChanges(context, body.tickets);
    if (validated.error) return errorResponse(validated.error, 400);

    const neededChanges = validated.changes.filter(changeIsNeeded);
    const payChanges = neededChanges.filter((change) => change.mode === 'pay');
    const freeChanges = neededChanges.filter((change) => change.mode !== 'pay');

    if (payChanges.length === 0) {
      const sent = await applyRegularisation(env, context, neededChanges);
      return jsonResponse({
        updated: true,
        updated_count: sent.filter((item) => item.ok).length,
        email_errors: sent.filter((item) => item.error),
      });
    }

    const freeSent = freeChanges.length
      ? await applyRegularisation(env, context, freeChanges)
      : [];

    const lineItems = [];
    let total = 0;
    for (const change of payChanges) {
      const difference = differenceFor(change.billet);
      if (difference <= 0) {
        return errorResponse('Ce billet est déjà au plein tarif', 400);
      }
      total += difference;
      lineItems.push({
        price_data: {
          currency: 'chf',
          product_data: {
            name: 'Régularisation tarif réduit PRINCE',
            description: `Billet ${change.billet.numero_billet}`,
          },
          unit_amount: Math.round(difference * 100),
        },
        quantity: 1,
      });
    }
    total = Math.round(total * 100) / 100;

    await markPendingPayment(env, payChanges);

    const origin = new URL(request.url).origin;
    const token = String(body.token);
    const email = String(context.commandes[0]?.email_commande || '').trim().toLowerCase();

    const sessionBody = {
      mode: 'payment',
      'locale': 'fr',
      'line_items': lineItems,
      'success_url': `${origin}/prince/regularisation?token=${encodeURIComponent(token)}&paid=1`,
      'cancel_url': `${origin}/prince/regularisation?token=${encodeURIComponent(token)}&canceled=1`,
      'client_reference_id': orderIds.join('-'),
      'metadata[type]': 'regularisation',
      'metadata[order_ids]': orderIds.join('-'),
      'metadata[ticket_ids]': payChanges.map((change) => change.id).join(','),
      'metadata[montant]': String(total),
    };
    if (email) sessionBody.customer_email = email;

    const requestId = String(body.request_id || '').replace(/[^a-zA-Z0-9-]/g, '').slice(0, 64) || crypto.randomUUID();
    const idempotencyKey = `reg-${orderIds.join('-')}-${payChanges.map((change) => change.id).sort((a, b) => a - b).join(',')}-${requestId}`;
    const session = await stripeRequest('POST', '/checkout/sessions', sessionBody, env.STRIPE_SECRET_KEY, idempotencyKey);
    if (!session.url) return errorResponse('Stripe n\'a pas renvoyé de lien de paiement', 500);

    return jsonResponse({
      url: session.url,
      session_id: session.id,
      montant_total: total,
      pending_count: payChanges.length,
      pay_count: payChanges.length,
      free_count: freeChanges.length,
      email_errors: freeSent.filter((item) => item.error),
    });
  } catch (err) {
    return errorResponse(err.message, 500);
  }
}
