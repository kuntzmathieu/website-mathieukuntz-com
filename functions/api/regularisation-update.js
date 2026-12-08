import { jsonResponse, errorResponse } from './_lib.js';
import {
  verifyRegularisationToken,
  fetchOrderContext,
  validateChanges,
  applyRegularisation,
} from './_regularisation.js';

export async function onRequestPost({ request, env }) {
  try {
    const body = await request.json();
    const orderIds = await verifyRegularisationToken(body.token, env.PRINCE_ADMIN_TOKEN);
    if (!orderIds) return errorResponse('Lien invalide ou expiré', 401);

    const requested = Array.isArray(body.tickets) ? body.tickets : [];
    if (requested.some((t) => String(t.mode || '').toLowerCase() === 'pay')) {
      return errorResponse('Un paiement est nécessaire. Utilisez le bouton de paiement.', 400);
    }

    const context = await fetchOrderContext(env, orderIds);
    const validated = validateChanges(context, requested);
    if (validated.error) return errorResponse(validated.error, 400);

    const sent = await applyRegularisation(env, context, validated.changes);
    const errors = sent.filter((item) => item.error);
    return jsonResponse({
      success: true,
      updated: sent.filter((item) => item.ok).length,
      email_errors: errors,
    });
  } catch (err) {
    return errorResponse(err.message, 500);
  }
}
