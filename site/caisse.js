"use strict";
// Caisse : tout ce qui a été reçu un jour donné, en liquide et par banque
const Caisse = (() => {
  const $ = (id) => document.getElementById(id);
  const { euros, dateFr, aujourdhui, element, messageErreur, lireTout } = Outils;
  const MODES = [["liquide", "Liquide"], ["banque", "Banque"], ["", "Mode non précisé"]];
  const TYPES = ["Cotisations", "Cartes FBC", "Événements", "Équipements"];
  const ordre = new Intl.Collator("fr", { sensitivity: "base" });
  let recettes = [], attendus = [], tour = 0;
  const { simple, demander } = Outils;
  const somme = (l) => Math.round(l.reduce((s, r) => s + r.montant, 0) * 100) / 100;
  const nom = (x) => [x?.nom, x?.prenom].filter(Boolean).join(" ");

  // Une ligne par paiement : { jour, mode, type, nom, objet, montant }
  function rassembler(membres, affiliations, evenements, inscriptions, commandes, paiements) {
    const l = [], de = (id) => nom(membres.find((m) => m.id === id)), ajouter = (jour, mode, type, qui, objet, montant) => { if (jour && montant > 0) l.push({ jour, mode: mode ?? "", type, nom: qui, objet, montant }); };
    for (const a of affiliations) {
      if (a.paye) ajouter(a.date_paiement, a.mode, TYPES[0], de(a.membre_id), `Cotisation ${a.annee}${a.equipement ? ` et ${a.equipement}` : ""}`, Number(a.cotisation ?? 0) + Number(a.montant_equipement));
      if (a.carte_payee) ajouter(a.carte_date, a.carte_mode, TYPES[1], de(a.membre_id), `Carte FBC ${a.annee}`, Number(a.carte_prix ?? 0));
    }
    // Les personnes inscrites et payées ensemble forment une seule ligne
    const groupes = new Map();
    for (const i of [...inscriptions].sort((a, b) => a.id - b.id)) {
      if (!i.paye) continue;
      const k = [i.reservation, i.date_paiement, i.mode].join("|");
      groupes.set(k, [...(groupes.get(k) ?? []), i]);
    }
    for (const g of groupes.values()) {
      const p = g.find((i) => i.membre_id) ?? g[0];
      ajouter(p.date_paiement, p.mode, TYPES[2], nom(p), `${evenements.find((e) => e.id === p.evenement_id)?.nom ?? ""}${g.length > 1 ? ` (${g.length} personnes)` : ""}`, g.reduce((s, i) => s + Number(i.montant ?? 0), 0));
    }
    for (const p of paiements) {
      const c = commandes.find((x) => x.id === p.commande_id);
      if (c) ajouter(p.date_paiement, p.mode, TYPES[3], nom(c), `${c.quantite} × ${c.article}, taille ${c.taille}${Number(p.montant) < Number(c.prix) * c.quantite ? " (paiement partiel)" : ""}`, Number(p.montant));
    }
    return l;
  }

  // ---------- Virements reçus ----------
  // Tout ce qui reste à payer pour les événements et les équipements, avec la communication demandée
  function paiementsAttendus(membres, _a, evenements, inscriptions, commandes, _p, demandes) {
    const l = [], prefixe = { souper: "SOUPER", car: "CAR" };
    const code = (p, d) => d ? `${p}-${String(d.id).padStart(4, "0")}` : "";
    for (const r of new Set(inscriptions.filter((i) => !i.attente && !i.paye && Number(i.montant) > 0).map((i) => i.reservation))) {
      const g = inscriptions.filter((i) => i.reservation === r && !i.attente).sort((a, b) => a.id - b.id), dus = g.filter((i) => !i.paye && Number(i.montant) > 0);
      const ev = evenements.find((e) => e.id === g[0].evenement_id);
      l.push({ nom: nom(g.find((i) => i.membre_id) ?? g[0]), noms: g.map(nom).join(" "), objet: `${ev?.nom ?? ""}, ${dus.length} personne${dus.length > 1 ? "s" : ""}`, montant: dus.reduce((s, i) => s + Number(i.montant), 0),
        code: code(prefixe[ev?.type], demandes.find((d) => d.reservation === r)),
        payer: (date) => db.from("inscriptions").update({ paye: true, mode: "banque", date_paiement: date }).in("id", dus.map((i) => i.id)).eq("paye", false).select("id") });
    }
    const reste = (c) => Math.round((Number(c.prix) * c.quantite - Number(c.montant_paye)) * 100) / 100;
    for (const id of new Set(commandes.filter((c) => c.membre_id && reste(c) > 0).map((c) => c.membre_id))) {
      const dus = commandes.filter((c) => c.membre_id === id && reste(c) > 0), qui = nom(membres.find((m) => m.id === id) ?? dus[0]);
      l.push({ nom: qui, noms: qui, objet: `Équipements : ${dus.map((c) => `${c.quantite} × ${c.article}`).join(", ")}`, montant: dus.reduce((s, c) => s + reste(c), 0), code: code("EQUIP", demandes.find((d) => d.membre_id === id)),
        payer: (date) => db.rpc("payer_articles", { p_ids: dus.map((c) => c.id), p_date: date, p_mode: "banque" }) });
    }
    return l.sort((a, b) => ordre.compare(a.nom, b.nom));
  }

  function chercherVirement() {
    const q = simple($("ca-communication").value), compact = q.replace(/[^a-z0-9]/g, ""), mots = q.split(" ").filter(Boolean);
    const vus = q ? attendus.filter((x) => (x.code && compact.includes(simple(x.code).replace("-", ""))) || mots.every((m) => simple(`${x.code} ${x.noms}`).includes(m))) : [];
    $("ca-virements").replaceChildren(...vus.slice(0, 10).map((x) => {
      const li = element("li"), b = element("button");
      b.type = "button";
      b.append(element("strong", `${x.nom} : ${euros(x.montant)}`), element("span", [x.code, x.objet].filter(Boolean).join(" · ")), element("span", "Noter comme payé par banque", "etat paye"));
      b.addEventListener("click", () => noterVirement(x));
      li.append(b);
      return li;
    }));
    if (q && !vus.length) $("ca-virement-info").textContent = "Rien à payer sous cette communication ou ce nom. C'est peut-être déjà noté.";
    else if (q) $("ca-virement-info").textContent = "";
  }

  async function noterVirement(x) {
    const d = $("ca-date-virement");
    if (!d.value || !d.validity.valid || d.value > aujourdhui()) { $("ca-virement-info").textContent = "Indiquez la date du virement (pas dans le futur)."; d.focus(); return; }
    if (!(await demander("Virement reçu ?", `${x.nom} a payé ${euros(x.montant)} par banque le ${dateFr(d.value)}, pour : ${x.objet}. Vérifiez que le montant de l'extrait est le même.`, "Noter comme payé", "Revenir"))) return;
    const { data, error } = await x.payer(d.value);
    const rien = !error && (Array.isArray(data) ? !data.length : !data);
    if (!error && !rien) $("ca-communication").value = "";
    await charger();
    $("ca-virement-info").textContent = error ? messageErreur(error) : rien ? "Ce paiement vient d'être noté par un autre responsable." : `${x.nom} : ${euros(x.montant)} notés par banque.`;
  }

  async function charger() {
    const ceTour = ++tour;
    if (!$("ca-date").value) $("ca-date").value = aujourdhui();
    $("ca-date").max = aujourdhui();
    $("ca-info").textContent = "Chargement de la caisse…";
    const r = await Promise.all(["membres", "affiliations", "evenements", "inscriptions", "commandes", "paiements_commandes", "demandes"].map((t) => lireTout(t)));
    if (ceTour !== tour) return;
    const erreur = r.find((x) => x.error)?.error;
    $("ca-info").textContent = erreur ? messageErreur(erreur) : "";
    recettes = erreur ? [] : rassembler(...r.map((x) => x.data));
    attendus = erreur ? [] : paiementsAttendus(...r.map((x) => x.data));
    if (!$("ca-date-virement").value) $("ca-date-virement").value = aujourdhui();
    chercherVirement();
    dessiner();
  }

  const duJour = () => recettes.filter((r) => r.jour === $("ca-date").value).sort((a, b) => ordre.compare(a.nom, b.nom) || TYPES.indexOf(a.type) - TYPES.indexOf(b.type));
  const compteur = (titre, valeur) => { const d = element("div"); d.append(element("dt", titre), element("dd", valeur)); return d; };

  function dessiner() {
    const l = duJour(), jour = $("ca-date").value;
    $("ca-suivant").disabled = !jour || jour >= aujourdhui();
    $("ca-imprimer").disabled = !l.length;
    $("ca-compteurs").replaceChildren(...MODES.filter(([m]) => m || l.some((r) => !r.mode)).map(([m, t]) => compteur(t, euros(somme(l.filter((r) => r.mode === m))))));
    $("ca-vide").hidden = l.length > 0;
    $("ca-vide").textContent = jour ? `Aucun paiement noté le ${dateFr(jour)}.` : "Choisissez une date.";
    $("ca-listes").replaceChildren(...MODES.flatMap(([m, titre]) => {
      const g = l.filter((r) => r.mode === m);
      if (!g.length) return [];
      const ul = element("ul", "", "cartes");
      ul.append(...g.map((r) => {
        const li = element("li"), d = element("div");
        d.append(element("strong", `${r.nom} : ${euros(r.montant)}`), element("span", r.objet));
        li.append(d);
        return li;
      }));
      const parType = TYPES.map((t) => [t, somme(g.filter((r) => r.type === t))]).filter(([, s]) => s).map(([t, s]) => `${t} ${euros(s)}`).join(" · ");
      return [element("h3", `${titre} : ${euros(somme(g))}`), element("p", parType, "aide"), ul];
    }));
  }

  function changerJour(n) {
    const d = new Date(`${$("ca-date").value || aujourdhui()}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + n);
    $("ca-date").value = d.toISOString().slice(0, 10);
    dessiner();
  }

  function imprimer() {
    const l = duJour(), contenu = MODES.flatMap(([m, titre]) => {
      const g = l.filter((r) => r.mode === m);
      if (!g.length) return [];
      return [element("h2", titre), Listes.tableau([["Nom", 30], ["Pour", 54], ["Montant", 16, "droite"]],
        [...g.map((r) => ({ cellules: [r.nom, r.objet, euros(r.montant)] })), { cellules: ["Total", "", euros(somme(g))], classe: "gras" }])];
    });
    Listes.libre("La Roue Houdinoise", "Caisse du jour", `Paiements reçus le ${dateFr($("ca-date").value)}`, "a4", ...contenu,
      element("p", "Montant compté en caisse :"), element("p", "Signature :"));
  }

  $("ca-date").addEventListener("change", dessiner);
  $("ca-precedent").addEventListener("click", () => changerJour(-1));
  $("ca-suivant").addEventListener("click", () => changerJour(1));
  $("ca-imprimer").addEventListener("click", imprimer);
  $("ca-communication").addEventListener("input", chercherVirement);

  return {
    charger,
    vider: () => { tour++; recettes = []; attendus = []; $("ca-date").value = $("ca-date-virement").value = $("ca-communication").value = $("ca-info").textContent = $("ca-virement-info").textContent = ""; $("ca-virements").replaceChildren(); dessiner(); },
  };
})();
