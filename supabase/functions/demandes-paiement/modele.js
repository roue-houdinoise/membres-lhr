// Contenu des demandes de paiement : qui doit combien, texte de l'e-mail et code QR de virement.
// Aucune connexion ici : ce fichier peut être testé seul.
export const euros = (n) => new Intl.NumberFormat("fr-BE", { style: "currency", currency: "EUR" }).format(n).replace(/\s/g, " ");
export const dateFr = (d) => d.split("-").reverse().join("/");
const nom = (x) => [x.prenom, x.nom].filter(Boolean).join(" ");
const arrondi = (n) => Math.round(n * 100) / 100;
export const emailValide = (e) => typeof e === "string" && e.length <= 200 && /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/.test(e.trim());
export const communication = (type, id) => `${{ souper: "SOUPER", car: "CAR", equipement: "EQUIP" }[type]}-${String(id).padStart(4, "0")}`;

// Une demande par réservation ayant encore quelque chose à payer
export function dossiersEvenement(ev, inscriptions, membres, acomptes = []) {
  const verse = (i) => arrondi(acomptes.filter((a) => a.inscription_id === i.id).reduce((s, a) => s + Number(a.montant), 0));
  const reste = (i) => i.montant === null ? null : Math.max(0, arrondi(Number(i.montant) - verse(i)));
  const groupes = new Map();
  for (const i of [...inscriptions].sort((a, b) => a.id - b.id)) if (!i.attente) groupes.set(i.reservation, [...(groupes.get(i.reservation) ?? []), i]);
  return [...groupes.entries()].map(([reservation, g]) => {
    const p = g.find((i) => i.membre_id) ?? g[0], dus = g.filter((i) => !i.paye && reste(i) !== 0), m = membres.find((x) => x.id === p.membre_id);
    const sansPrix = g.some((i) => !i.paye && i.montant === null);
    return {
      type: ev.type, reservation, membre_id: null, nom: nom(p), tri: `${p.nom} ${p.prenom ?? ""}`, email: m?.email ?? null, objet: ev.nom, date: ev.date,
      lignes: dus.map((i) => ({ texte: [nom(i), i.tarif, i.menu].filter(Boolean).join(", ") + (verse(i) ? ` (déjà payé : ${euros(verse(i))})` : ""), montant: reste(i) })),
      montant: sansPrix ? null : arrondi(dus.reduce((s, i) => s + reste(i), 0)), du: dus.length > 0,
    };
  }).filter((d) => d.du);
}

// Une demande par membre pour tous ses articles pas entièrement payés
export function dossiersEquipement(commandes, membres) {
  const groupes = new Map();
  for (const c of [...commandes].sort((a, b) => a.id - b.id)) {
    const reste = arrondi(Number(c.prix) * c.quantite - Number(c.montant_paye));
    if (c.membre_id && !c.pour_stock && reste > 0) groupes.set(c.membre_id, [...(groupes.get(c.membre_id) ?? []), { ...c, reste }]);
  }
  return [...groupes.entries()].map(([membre_id, g]) => {
    const m = membres.find((x) => x.id === membre_id) ?? g[0];
    return {
      type: "equipement", reservation: null, membre_id, nom: nom(m), tri: `${m.nom} ${m.prenom ?? ""}`, email: m.email ?? null, objet: "Équipements du club", date: null,
      lignes: g.map((c) => ({ texte: `${c.quantite} × ${c.article}, taille ${c.taille}${Number(c.montant_paye) > 0 ? ` (déjà payé : ${euros(c.montant_paye)})` : ""}`, montant: c.reste })),
      montant: arrondi(g.reduce((s, c) => s + c.reste, 0)),
    };
  });
}

// Code QR européen de virement (norme EPC069-12, version 2)
export const epc = (d, r) => ["BCD", "002", "1", "SCT", "", r.beneficiaire, r.iban, `EUR${d.montant.toFixed(2)}`, "", "", d.communication].join("\n");
export const ibanLisible = (i) => i.replace(/(.{4})(?=.)/g, "$1 ");

const intro = (d) => d.type === "equipement" ? "Voici le montant à payer pour vos équipements du club :" : `Voici le montant à payer pour « ${d.objet} » du ${dateFr(d.date)} :`;
export const sujet = (d) => `${d.objet} : ${euros(d.montant)} à payer – La Roue Houdinoise`;
const APRES = "Votre paiement peut croiser ce message. Si vous avez déjà payé, n'en tenez pas compte.";
const DOUTE = "Un doute ? Avant de payer, demandez confirmation à un responsable du club.";

export function texte(d, r, limite) {
  return [`Bonjour ${d.nom},`, "", intro(d), "", ...d.lignes.map((l) => `- ${l.texte} : ${euros(l.montant)}`), "", `Total à payer : ${euros(d.montant)}`, ...(limite ? [`À payer avant le ${dateFr(limite)}`] : []), "",
    "Sur ordinateur, scannez le code QR avec l'application de votre banque : le virement se remplit tout seul.", "Sur téléphone, faites un virement avec ces données :", "",
    `Compte : ${ibanLisible(r.iban)}`, `Bénéficiaire : ${r.beneficiaire}`, `Montant : ${euros(d.montant)}`, `Communication : ${d.communication}`, "",
    "Merci d'indiquer exactement cette communication.", "", APRES, DOUTE, "", "Salutations sportives,", "Le comité de La Roue Houdinoise"].join("\n");
}

const h = (t) => String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
export function html(d, r, limite) {
  const cellule = "padding:8px 0;border-bottom:1px solid #dde3e0;", donnee = (a, b) => `<tr><td style="padding:4px 14px 4px 0;color:#55605b">${a}</td><td style="padding:4px 0;font-weight:bold">${h(b)}</td></tr>`;
  return `<!doctype html><html lang="fr"><body style="margin:0;padding:16px;background:#f3f6f4;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.5;color:#1c2420">
<div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:8px;overflow:hidden">
<div style="background:#14532d;color:#ffffff;padding:16px 20px;font-size:20px;font-weight:bold">La Roue Houdinoise</div>
<div style="padding:20px">
<p style="margin-top:0">Bonjour ${h(d.nom)},</p><p>${h(intro(d))}</p>
<table style="width:100%;border-collapse:collapse">${d.lignes.map((l) => `<tr><td style="${cellule}">${h(l.texte)}</td><td style="${cellule}text-align:right;white-space:nowrap;vertical-align:top">${h(euros(l.montant))}</td></tr>`).join("")}
<tr><td style="padding:10px 0;font-weight:bold">Total à payer</td><td style="padding:10px 0;text-align:right;font-weight:bold;font-size:20px;white-space:nowrap">${h(euros(d.montant))}</td></tr></table>
${limite ? `<p><strong>À payer avant le ${h(dateFr(limite))}</strong></p>` : ""}
<p><strong>Sur ordinateur</strong>, scannez ce code avec l'application de votre banque : le virement se remplit tout seul.</p>
<p style="text-align:center"><img src="cid:qr" width="220" height="220" alt="Code QR de virement. Les mêmes données sont écrites ci-dessous."></p>
<p><strong>Sur téléphone</strong>, faites un virement avec ces données :</p>
<table style="border-collapse:collapse">${donnee("Compte", ibanLisible(r.iban))}${donnee("Bénéficiaire", r.beneficiaire)}${donnee("Montant", euros(d.montant))}${donnee("Communication", d.communication)}</table>
<p>Merci d'indiquer exactement cette communication.</p>
<p style="color:#55605b;font-size:14px">${h(APRES)}<br>${h(DOUTE)}</p>
<p style="margin-bottom:0">Salutations sportives,<br>Le comité de La Roue Houdinoise</p>
</div></div></body></html>`;
}
