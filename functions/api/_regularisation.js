import { nocodbGet, nocodbPatch } from './_lib.js';
import { generateTicketPDF } from './_pdf.js';
import { sendTicketEmail } from './_email.js';

const FULL_PRICE = 29;
const CUTOFF_YEAR = 2001;
const VALID_MODES = ['maj', 'pay', 'accord'];
const DONE_STATUSES = ['paye', 'maj', 'accord', 'deja_regule'];

function enc(value) {
  return new TextEncoder().encode(value);
}

function toHex(buffer) {
  return [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function hmacHex(secret, payload) {
  const key = await crypto.subtle.importKey(
    'raw',
    enc(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc(payload));
  return toHex(sig);
}

function timingSafeEqual(a, b) {
  const left = String(a || '');
  const right = String(b || '');
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i++) diff |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return diff === 0;
}

async function verifyRegularisationToken(token, secret) {
  if (!token || !secret) return null;
  const idx = token.lastIndexOf('.');
  if (idx <= 0 || idx === token.length - 1) return null;
  const payload = token.slice(0, idx);
  const signature = token.slice(idx + 1);
  const expected = await hmacHex(secret, payload);
  if (!timingSafeEqual(signature, expected)) return null;
  const ids = payload.split('-').map((part) => Number(part));
  if (!ids.length || ids.some((id) => !Number.isInteger(id) || id <= 0)) return null;
  return [...new Set(ids)];
}

async function makeRegularisationToken(orderIds, secret) {
  const payload = [...new Set(orderIds.map(Number))].sort((a, b) => a - b).join('-');
  const signature = await hmacHex(secret, payload);
  return `${payload}.${signature}`;
}

function parseRegularisationNote(note) {
  const text = String(note || '');
  const status = text.match(/regularisation=([a-z_]+)/i)?.[1]?.toLowerCase() || '';
  const mode = text.match(/mode=([a-z_]+)/i)?.[1]?.toLowerCase() || '';
  return { status, mode, done: DONE_STATUSES.includes(status) };
}

function stripRegularisationNote(note) {
  return String(note || '')
    .split('|')
    .map((part) => part.trim())
    .filter((part) => part && !part.toLowerCase().startsWith('regularisation='))
    .join(' | ');
}

function buildRegularisationNote(note, status, mode) {
  const base = stripRegularisationNote(note);
  const segment = `regularisation=${status}; mode=${mode}; date=${new Date().toISOString()}`;
  return base ? `${base} | ${segment}` : segment;
}

function differenceFor(billet) {
  const paid = Number(billet.prix_paye);
  return Number.isFinite(paid) ? Math.max(0, FULL_PRICE - paid) : 0;
}

function needsRegularisation(billet) {
  const year = Number(billet.annee_naissance);
  const status = parseRegularisationNote(billet.note);
  return billet.type === 'tarif réduit'
    && Number.isInteger(year)
    && year <= CUTOFF_YEAR
    && !status.done;
}

async function fetchOrderContext(env, orderIds) {
  const commandes = [];
  const billets = [];
  for (const id of orderIds) {
    const commandeData = await nocodbGet(env, env.NOCODB_TABLE_COMMANDES, {
      where: `(Id,eq,${id})`,
      limit: 1,
    });
    if (commandeData.list?.[0]) commandes.push(commandeData.list[0]);

    const billetsData = await nocodbGet(env, env.NOCODB_TABLE_BILLETS, {
      where: `(prince_ge2026_commandes_id,eq,${id})`,
      limit: 100,
    });
    for (const billet of billetsData.list || []) {
      billets.push({ ...billet, commande_id: id });
    }
  }
  return { commandes, billets };
}

function orderEmailFor(context, billet) {
  const commande = context.commandes.find((c) => Number(c.Id) === Number(billet.commande_id));
  return String(commande?.email_commande || '').trim().toLowerCase();
}

function validateChanges(context, changes) {
  if (!Array.isArray(changes) || changes.length === 0) {
    return { error: 'Aucun billet à mettre à jour' };
  }

  const byId = new Map(context.billets.map((b) => [Number(b.Id), b]));
  const clean = [];
  for (const change of changes) {
    const id = Number(change.id);
    const billet = byId.get(id);
    if (!billet) return { error: 'Billet introuvable dans cette commande' };

    const prenom = String(change.prenom || '').trim();
    const nom = String(change.nom || '').trim();
    const annee = Number(change.annee_naissance);
    const email = String(change.email_personne || '').trim().toLowerCase();
    const mode = String(change.mode || '').toLowerCase();
    const declareUnder25 = change.declare_under_25 === true;

    if (!prenom || !nom) return { error: 'Prénom et nom obligatoires pour chaque billet' };
    if (!Number.isInteger(annee) || annee < 1900 || annee > new Date().getFullYear()) {
      return { error: 'Année de naissance invalide' };
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return { error: 'Email invalide' };
    }
    if (!VALID_MODES.includes(mode)) return { error: 'Choix de régularisation invalide' };

    const isReduced = billet.type === 'tarif réduit';
    if (isReduced && mode === 'maj' && annee < 2001) {
      return { error: 'Une personne née en 2000 ou avant a 25 ans ou plus. Choisissez de régler la différence ou de confirmer un accord particulier' };
    }
    if (isReduced && mode === 'maj' && annee === 2001 && !declareUnder25) {
      return { error: 'Pour une personne née en 2001, confirmez que l\u2019anniversaire tombe après le 10 décembre ou choisissez de régler la différence' };
    }

    clean.push({
      id,
      billet,
      prenom,
      nom,
      annee_naissance: annee,
      email_personne: email,
      mode,
      declare_under_25: declareUnder25,
    });
  }
  return { changes: clean };
}

function changeIsNeeded(change) {
  const billet = change.billet;
  const parsed = parseRegularisationNote(billet.note);
  if (parsed.status === 'pending') return true;
  if (change.mode !== 'maj') return true;
  return String(billet.prenom || '') !== change.prenom
    || String(billet.nom || '') !== change.nom
    || Number(billet.annee_naissance) !== change.annee_naissance
    || String(billet.email_personne || '').trim().toLowerCase() !== change.email_personne;
}

async function sendUpdatedTicket(env, context, billet) {
  const emailDest = String(billet.email_personne || '').trim().toLowerCase() || orderEmailFor(context, billet);
  if (!emailDest) return { billet: billet.Id, error: 'Pas d\u2019email destinataire' };
  if (!env.RESEND_API_KEY) return { billet: billet.Id, error: 'RESEND_API_KEY non configuré' };

  try {
    const pdfBase64 = await generateTicketPDF(billet);
    await sendTicketEmail(env, emailDest, billet, pdfBase64);
    await nocodbPatch(env, env.NOCODB_TABLE_BILLETS, billet.Id, { email_envoye: true });
    return { billet: billet.Id, email: emailDest, ok: true };
  } catch (err) {
    return { billet: billet.Id, email: emailDest, error: err.message };
  }
}

async function applyRegularisation(env, context, changes) {
  const sent = [];
  for (const change of changes) {
    const billet = change.billet;
    if (!changeIsNeeded(change)) {
      sent.push({ billet: billet.Id, skipped: 'unchanged' });
      continue;
    }
    const isPay = change.mode === 'pay';
    const type = isPay ? 'plein tarif' : billet.type;
    const prixPaye = isPay ? FULL_PRICE : Number(billet.prix_paye);
    const status = isPay ? 'paye' : change.mode;
    const note = buildRegularisationNote(billet.note, status, change.mode);

    const updated = {
      ...billet,
      prenom: change.prenom,
      nom: change.nom,
      annee_naissance: change.annee_naissance,
      email_personne: change.email_personne,
      type,
      prix_paye: prixPaye,
      note,
    };

    await nocodbPatch(env, env.NOCODB_TABLE_BILLETS, billet.Id, {
      prenom: updated.prenom,
      nom: updated.nom,
      annee_naissance: updated.annee_naissance,
      email_personne: updated.email_personne,
      type: updated.type,
      prix_paye: updated.prix_paye,
      note: updated.note,
      email_envoye: false,
    });

    sent.push(await sendUpdatedTicket(env, context, updated));
  }
  return sent;
}

async function markPendingPayment(env, changes) {
  for (const change of changes) {
    if (!changeIsNeeded(change)) continue;
    await nocodbPatch(env, env.NOCODB_TABLE_BILLETS, change.billet.Id, {
      prenom: change.prenom,
      nom: change.nom,
      annee_naissance: change.annee_naissance,
      email_personne: change.email_personne,
      note: buildRegularisationNote(change.billet.note, 'pending', change.mode),
    });
  }
}

async function finalizeRegularisation(env, orderIds, payTicketIds) {
  const context = await fetchOrderContext(env, orderIds);
  const paySet = new Set(payTicketIds.map(Number));
  const sent = [];

  for (const billet of context.billets) {
    const parsed = parseRegularisationNote(billet.note);
    if (parsed.status === 'paye' && billet.email_envoye) {
      sent.push({ billet: billet.Id, skipped: 'already_paid' });
      continue;
    }

    const isPay = parsed.status === 'paye' || paySet.has(Number(billet.Id)) || parsed.mode === 'pay';
    if (!isPay && parsed.status !== 'pending' && billet.email_envoye !== false) {
      continue;
    }
    const type = isPay ? 'plein tarif' : billet.type;
    const prixPaye = isPay ? FULL_PRICE : Number(billet.prix_paye);
    const status = isPay ? 'paye' : (parsed.mode === 'accord' ? 'accord' : 'maj');
    const note = buildRegularisationNote(billet.note, status, parsed.mode || (isPay ? 'pay' : 'maj'));

    const updated = {
      ...billet,
      type,
      prix_paye: prixPaye,
      note,
    };

    await nocodbPatch(env, env.NOCODB_TABLE_BILLETS, billet.Id, {
      type: updated.type,
      prix_paye: updated.prix_paye,
      note: updated.note,
      email_envoye: false,
    });

    sent.push(await sendUpdatedTicket(env, context, updated));
  }

  return sent;
}

export {
  FULL_PRICE,
  CUTOFF_YEAR,
  verifyRegularisationToken,
  makeRegularisationToken,
  parseRegularisationNote,
  needsRegularisation,
  differenceFor,
  changeIsNeeded,
  fetchOrderContext,
  orderEmailFor,
  validateChanges,
  applyRegularisation,
  markPendingPayment,
  finalizeRegularisation,
};
