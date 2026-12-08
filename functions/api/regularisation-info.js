import { jsonResponse, errorResponse } from './_lib.js';
import {
  verifyRegularisationToken,
  parseRegularisationNote,
  needsRegularisation,
  differenceFor,
  fetchOrderContext,
} from './_regularisation.js';

export async function onRequestGet({ request, env }) {
  try {
    const url = new URL(request.url);
    const token = url.searchParams.get('token') || '';
    const orderIds = await verifyRegularisationToken(token, env.PRINCE_ADMIN_TOKEN);
    if (!orderIds) return errorResponse('Lien invalide ou expiré', 401);

    const context = await fetchOrderContext(env, orderIds);
    if (context.billets.length === 0) return errorResponse('Aucun billet trouvé pour ce lien', 404);

    const tickets = context.billets.map((billet) => {
      const status = parseRegularisationNote(billet.note);
      const needs = needsRegularisation(billet);
      return {
        id: billet.Id,
        numero_billet: billet.numero_billet,
        prenom: billet.prenom || '',
        nom: billet.nom || '',
        annee_naissance: billet.annee_naissance || '',
        email_personne: billet.email_personne || '',
        type: billet.type || '',
        prix_paye: Number(billet.prix_paye) || 0,
        status: status.status || '',
        mode: status.mode || '',
        done: status.done,
        needs_regularisation: needs,
        difference: differenceFor(billet),
      };
    });

    const totalDifference = tickets
      .filter((t) => t.needs_regularisation)
      .reduce((sum, t) => sum + t.difference, 0);

    const response = jsonResponse({
      orders: context.commandes.map((c) => ({
        id: c.Id,
        email: c.email_commande || '',
        date: c.date_commande || '',
      })),
      email: context.commandes[0]?.email_commande || '',
      tickets,
      total_difference: Math.round(totalDifference * 100) / 100,
      all_done: tickets.every((t) => !t.needs_regularisation),
    });
    response.headers.set('Cache-Control', 'no-store');
    return response;
  } catch (err) {
    return errorResponse(err.message, 500);
  }
}
