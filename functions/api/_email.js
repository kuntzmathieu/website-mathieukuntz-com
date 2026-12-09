import { GUIDE_PDF_BASE64 } from './_guide.js';

const RESEND_API = 'https://api.resend.com/emails';

export async function sendTicketEmail(env, toEmail, billet, pdfBase64) {
  const prixPaye = Number(billet.prix_paye);
  const prixFormate = Number.isFinite(prixPaye) ? prixPaye.toFixed(2).replace('.', ',') : '0,00';
  const isDegriffe = billet.type === 'dégriffé';
  const typeAffiche = isDegriffe ? 'Dégriffé' : billet.type;
  const tarifReduitNote = billet.type === 'tarif réduit'
    ? `<p style="color:#E8C76A;font-size:12px;margin:8px 0 0 0;line-height:1.6;">Tarif réduit : moins de 25 ans au 10 décembre 2026. Le nom et l'année de naissance doivent correspondre à la personne qui utilise le billet. Contrôle d'âge possible à l'entrée.</p>`
    : '';
  const degriffeNote = isDegriffe
    ? `<div style="background:rgba(232,199,106,0.12);border:1px solid rgba(232,199,106,0.5);border-radius:12px;padding:16px;margin:0 0 24px 0;">
        <p style="color:#E8C76A;font-size:13px;font-weight:700;letter-spacing:2px;margin:0 0 6px 0;">DÉGRIFFÉ</p>
        <p style="color:#F2EFEA;font-size:13px;line-height:1.6;margin:0;">Place à confort ou visibilité moindre. Le placement vous sera indiqué à l'entrée par l'équipe.</p>
      </div>`
    : '';
  const html = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
<body style="margin:0;padding:0;background:#0A0A14;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <div style="max-width:560px;margin:0 auto;padding:40px 24px;">
    <div style="text-align:center;margin-bottom:32px;">
      <h1 style="color:#E8C76A;font-size:28px;letter-spacing:4px;margin:0;font-weight:700;">PRINCE</h1>
      <p style="color:#F2EFEA;font-size:14px;opacity:0.6;margin:4px 0 0 0;">10 décembre 2026 · 20h00 · Théâtre de la Madeleine, Genève</p>
    </div>

    <div style="background:rgba(255,255,255,0.03);border:1px solid rgba(232,199,106,0.2);border-radius:16px;padding:32px;margin-bottom:24px;">
      <p style="color:#F2EFEA;font-size:16px;line-height:1.6;margin:0 0 16px 0;">
        Bonjour <strong>${billet.prenom}</strong>,
      </p>
      <p style="color:#F2EFEA;font-size:15px;line-height:1.6;opacity:0.85;margin:0 0 16px 0;">
        Voici votre billet pour le spectacle PRINCE. Présentez-le à l'entrée le soir de la représentation.
      </p>
      <p style="color:#F2EFEA;font-size:15px;line-height:1.6;opacity:0.85;margin:0 0 24px 0;">
        <strong>Un guide du spectateur est joint à cet email.</strong> Lisez-le attentivement avant le spectacle : il contient tout ce qu'il faut savoir pour profiter au mieux de l'expérience.
      </p>

      ${degriffeNote}

      <div style="background:rgba(0,0,0,0.3);border-radius:12px;padding:20px;margin-bottom:24px;">
        <p style="color:#E8C76A;font-size:11px;letter-spacing:2px;margin:0 0 8px 0;">NUMÉRO DE BILLET</p>
        <p style="color:#F2EFEA;font-size:18px;font-weight:700;margin:0 0 16px 0;font-family:monospace;">${billet.numero_billet}</p>
        <p style="color:#F2EFEA;font-size:14px;margin:0 0 4px 0;">${billet.prenom} ${billet.nom}</p>
        <p style="color:#F2EFEA;font-size:13px;opacity:0.6;margin:0;">${typeAffiche} · ${prixFormate} CHF</p>
        ${billet.type === 'invitation' ? '<p style="color:#E8C76A;font-size:12px;margin:8px 0 0 0;">Billet nominatif, non transférable.</p>' : ''}
        ${tarifReduitNote}
      </div>

      <div style="background:rgba(0,0,0,0.3);border-radius:12px;padding:20px;margin-bottom:24px;">
        <p style="color:#E8C76A;font-size:11px;letter-spacing:2px;margin:0 0 8px 0;">LIEU</p>
        <p style="color:#F2EFEA;font-size:14px;margin:0 0 4px 0;">Salle Centrale de la Madeleine</p>
        <p style="color:#F2EFEA;font-size:14px;margin:0 0 4px 0;">Théâtre de la Madeleine</p>
        <p style="color:#F2EFEA;font-size:13px;opacity:0.6;margin:0 0 4px 0;">10 rue de la Madeleine</p>
        <p style="color:#F2EFEA;font-size:13px;opacity:0.6;margin:0;">1204 Genève</p>
      </div>

      <div style="background:rgba(0,0,0,0.3);border-radius:12px;padding:20px;margin-bottom:24px;">
        <p style="color:#E8C76A;font-size:11px;letter-spacing:2px;margin:0 0 8px 0;">HORAIRES</p>
        <p style="color:#F2EFEA;font-size:14px;margin:0 0 4px 0;">Ouverture des portes : 19h00</p>
        <p style="color:#F2EFEA;font-size:14px;margin:0 0 4px 0;">Début du spectacle : 20h00</p>
        <p style="color:#F2EFEA;font-size:14px;margin:0 0 4px 0;">Durée : environ 1h30, sans entracte</p>
        <p style="color:#F2EFEA;font-size:14px;margin:0;">Fermeture des portes : 20h00 (aucune entrée tardive)</p>
      </div>

      <div style="background:rgba(0,0,0,0.3);border-radius:12px;padding:20px;margin-bottom:24px;">
        <p style="color:#E8C76A;font-size:11px;letter-spacing:2px;margin:0 0 8px 0;">SUR PLACE</p>
        <p style="color:#F2EFEA;font-size:13px;opacity:0.85;line-height:1.6;margin:0;">
          Placement libre. Pensez à venir en avance.
        </p>
      </div>

      <div style="background:rgba(0,0,0,0.3);border-radius:12px;padding:20px;margin-bottom:24px;">
        <p style="color:#E8C76A;font-size:11px;letter-spacing:2px;margin:0 0 8px 0;">ACCÈS</p>
        <p style="color:#F2EFEA;font-size:13px;opacity:0.85;line-height:1.6;margin:0 0 8px 0;">
          Arrêt Môlard à 2 minutes : lignes 12, 10, 7, 2 et 36.<br>
          Parkings Saint-Antoine, Mont-Blanc et Villereuse à proximité.
        </p>
        <p style="color:#F2EFEA;font-size:13px;opacity:0.85;line-height:1.6;margin:0;">
          Accès PMR de plain-pied. Rampe disponible sur demande auprès de la salle.
        </p>
      </div>

      <div style="background:rgba(0,0,0,0.3);border-radius:12px;padding:20px;margin-bottom:24px;">
        <p style="color:#E8C76A;font-size:11px;letter-spacing:2px;margin:0 0 8px 0;">BAR ET RESTAURATION</p>
        <p style="color:#F2EFEA;font-size:13px;opacity:0.85;line-height:1.6;margin:0;">
          Le Barmad, bar et restauration indépendants, vous accueille une heure avant et une heure après l'événement. Boissons et snacks autorisés dans le théâtre. Paiement en espèces ou par TWINT. Verre consigné : 2 CHF.
        </p>
      </div>

      <p style="color:#F2EFEA;font-size:14px;line-height:1.6;opacity:0.7;margin:0;">
        Le billet PDF est joint à cet email. Présentez-le à l'entrée (en numérique ou papier). Conservez-le précieusement.
      </p>
    </div>

    <p style="color:#F2EFEA;font-size:12px;opacity:0.4;text-align:center;line-height:1.6;margin:0;">
      Questions ? Répondez à cet email ou écrivez à mk@mathieukuntz.org.
    </p>
  </div>
</body>
</html>`;

  const body = {
    from: 'PRINCE <billets@mathieukuntz.com>',
    to: [toEmail],
    reply_to: 'mk@mathieukuntz.org',
    subject: `Votre billet - PRINCE · ${billet.numero_billet}`,
    html,
    attachments: [{
      filename: `billet-${billet.numero_billet}.pdf`,
      content: pdfBase64,
    }, {
      filename: 'guide-du-spectateur-prince.pdf',
      content: GUIDE_PDF_BASE64,
      content_type: 'application/pdf',
    }],
  };

  const send = async (payload) => {
    const res = await fetch(RESEND_API, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.text();
      throw new Error(`Resend ${res.status}: ${err}`);
    }
    return res.json();
  };

  try {
    return await send(body);
  } catch (err) {
    // Le billet doit partir même si le guide est momentanément inaccessible.
    if (body.attachments.length > 1) {
      return send({ ...body, attachments: [body.attachments[0]] });
    }
    throw err;
  }
}
