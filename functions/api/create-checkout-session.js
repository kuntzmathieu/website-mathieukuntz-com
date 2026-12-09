import { stripeRequest, jsonResponse, errorResponse } from './_lib.js';
import { sendMetaEvent, buildUserData } from './_meta.js';

const PRIX_DEGRIFFE = 20;

export async function onRequestPost({ request, env }) {
  try {
    const body = await request.json();
    const degriffeQt = Math.max(0, parseInt(body.degriffe) || 0);
    const pleinQt = Math.max(0, parseInt(body.plein_tarif) || 0);
    const reduitQt = Math.max(0, parseInt(body.tarif_reduit) || 0);
    const sourceRaw = String(body.source || '').toLowerCase();
    const source = ['affiche', 'affiche_concorde', 'affiche_uni', 'meta', 'email', 'partenaire', 'direct', 'invitation', 'admin'].includes(sourceRaw) ? sourceRaw : 'direct';

    if (pleinQt > 0 || reduitQt > 0) {
      return errorResponse('Le spectacle est complet. Seules les places dégriffées restent disponibles.', 400);
    }
    if (degriffeQt === 0) {
      return errorResponse('Sélectionnez au moins une place dégriffée', 400);
    }
    if (degriffeQt > 10) {
      return errorResponse('Maximum 10 places dégriffées par commande', 400);
    }

    const lineItems = [];
    const billetsPreview = [];

    for (let i = 0; i < degriffeQt; i++) {
      lineItems.push({
        price_data: {
          currency: 'chf',
          product_data: { name: 'Place dégriffée (confort/visibilité moindre)' },
          unit_amount: PRIX_DEGRIFFE * 100,
        },
        quantity: 1,
      });
      billetsPreview.push({ type: 'dégriffé', prix: PRIX_DEGRIFFE, prix_avant: PRIX_DEGRIFFE });
    }

    const montantTotal = degriffeQt * PRIX_DEGRIFFE;
    const counts = { 'dégriffé': degriffeQt };

    const origin = new URL(request.url).origin;
    const eventSourceUrl = (request.headers.get('referer') || `${origin}/prince`).slice(0, 500);
    const clientFbc = sanitizeFbc(body.fbc, body.fbclid);
    const userData = await buildUserData(request, clientFbc ? { fbc: clientFbc } : {});
    const session = await stripeRequest('POST', '/checkout/sessions', {
      mode: 'payment',
      'ui_mode': 'embedded',
      'line_items': lineItems,
      'redirect_on_completion': 'never',
      'metadata[plein_tarif]': '0',
      'metadata[tarif_reduit]': '0',
      'metadata[degriffe]': String(degriffeQt),
      'metadata[montant_avant]': String(montantTotal),
      'metadata[montant_total]': String(montantTotal),
      'metadata[code_promo]': '',
      'metadata[source]': source,
      'metadata[billet_types]': JSON.stringify(counts),
      'metadata[billets_detail]': JSON.stringify(billetsPreview.map(b => ({ type: b.type, prix: b.prix, prix_avant: b.prix_avant }))),
      'metadata[fbp]': (userData.fbp || '').slice(0, 500),
      'metadata[fbc]': (clientFbc || userData.fbc || '').slice(0, 500),
      'metadata[client_ip]': userData.client_ip_address || '',
      'metadata[client_ua]': (userData.client_user_agent || '').slice(0, 500),
      'metadata[event_source_url]': eventSourceUrl,
    }, env.STRIPE_SECRET_KEY);

    const eventId = body.event_id || crypto.randomUUID();
    await sendMetaEvent(env, {
      event_name: 'InitiateCheckout',
      event_time: Math.floor(Date.now() / 1000),
      event_id: eventId,
      action_source: 'website',
      event_source_url: eventSourceUrl,
      user_data: userData,
      custom_data: {
        currency: 'CHF',
        value: montantTotal,
        content_name: 'PRINCE - dégriffé',
        content_type: 'product',
        content_ids: ['PRINCE-GE2026-DEGRIFFE'],
        num_items: degriffeQt,
      },
    });

    return jsonResponse({
      clientSecret: session.client_secret,
      session_id: session.id,
      montant_avant_remise: montantTotal,
      montant_total: montantTotal,
      billets: billetsPreview,
      event_id: eventId,
    });
  } catch (err) {
    return errorResponse(err.message, 500);
  }
}

function sanitizeFbc(fbc, fbclid) {
  const value = typeof fbc === 'string' ? fbc.trim() : '';
  const validFbc = /^fb\.\d+\.\d+\.[^\s;]{1,450}$/.test(value) ? value : '';

  const clickId = typeof fbclid === 'string' ? fbclid.trim() : '';
  if (clickId && /^[^\s;]{1,500}$/.test(clickId)) {
    if (validFbc && validFbc.endsWith('.' + clickId)) return validFbc;
    return `fb.1.${Date.now()}.${clickId}`;
  }

  return validFbc;
}
