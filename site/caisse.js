"use strict";
// Caisse : tout ce qui a été reçu un jour donné, en liquide et par banque
const Caisse = (() => {
  const $ = (id) => document.getElementById(id);
  const { euros, dateFr, aujourdhui, element, messageErreur, lireTout, arrondi, versTexte, montant: lireMontant, joindreAcomptes } = Outils;
  const MODES = [["liquide", "Liquide"], ["banque", "Banque"], ["", "Mode non précisé"]];
  const TYPES = ["Cotisations", "Cartes FBC", "Événements", "Équipements"];
  const ordre = new Intl.Collator("fr", { sensitivity: "base" });
  let recettes = [], attendus = [], fiches = [], annees = new Set(), tour = 0;
  const { simple, demander } = Outils;
  const somme = (l) => Math.round(l.reduce((s, r) => s + r.montant, 0) * 100) / 100;
  const nom = (x) => [x?.nom, x?.prenom].filter(Boolean).join(" ");

  // Une ligne par paiement : { jour, mode, type, nom, objet, montant }
  function rassembler(membres, affiliations, evenements, inscriptions, commandes, paiements, _d, acomptes) {
    const l = [], de = (id) => nom(membres.find((m) => m.id === id)), ajouter = (jour, mode, type, qui, objet, montant) => { if (jour && montant > 0) l.push({ jour, mode: mode ?? "", type, nom: qui, objet, montant }); };
    for (const a of affiliations) {
      if (a.paye) ajouter(a.date_paiement, a.mode, TYPES[0], de(a.membre_id), `Cotisation ${a.annee}${a.equipement ? ` et ${a.equipement}` : ""}`, Number(a.cotisation ?? 0) + Number(a.montant_equipement));
      if (a.carte_payee) ajouter(a.carte_date, a.carte_mode, TYPES[1], de(a.membre_id), `Carte FBC ${a.annee}`, Number(a.carte_prix ?? 0));
    }
    // Un accompagnant s'affiche avec le nom de la personne principale
    const qui = (i) => { const g = inscriptions.filter((x) => x.reservation === i.reservation).sort((a, b) => a.id - b.id), t = g.find((x) => x.membre_id) ?? g[0]; return t === i ? nom(i) : `${nom(i)} (avec ${nom(t)})`; };
    // Les personnes inscrites et payées ensemble forment une seule ligne
    const groupes = new Map();
    for (const i of [...inscriptions].sort((a, b) => a.id - b.id)) {
      if (!i.paye) continue;
      const k = [i.reservation, i.date_paiement, i.mode].join("|");
      groupes.set(k, [...(groupes.get(k) ?? []), i]);
    }
    for (const g of groupes.values()) {
      const p = g.find((i) => i.membre_id) ?? g[0];
      ajouter(p.date_paiement, p.mode, TYPES[2], qui(p), `${evenements.find((e) => e.id === p.evenement_id)?.nom ?? ""}${g.length > 1 ? ` (${g.length} personnes)` : ""}${g.some((i) => i.verse) ? " (solde)" : ""}`, arrondi(g.reduce((s, i) => s + Number(i.montant ?? 0) - i.verse, 0)));
    }
    for (const a of acomptes) {
      const i = inscriptions.find((x) => x.id === a.inscription_id);
      if (i) ajouter(a.date_paiement, a.mode, TYPES[2], qui(i), `${evenements.find((e) => e.id === i.evenement_id)?.nom ?? ""} (acompte)`, Number(a.montant));
    }
    for (const p of paiements) {
      const c = commandes.find((x) => x.id === p.commande_id);
      if (c) ajouter(p.date_paiement, p.mode, TYPES[3], nom(c), `${c.quantite} × ${c.article}, taille ${c.taille}${Number(p.montant) < Number(c.prix) * c.quantite ? " (paiement partiel)" : ""}`, Number(p.montant));
    }
    return l;
  }

  // ---------- Paiements reçus ----------
  // Tout ce qui reste à payer, avec la communication demandée
  function paiementsAttendus(membres, affiliations, evenements, inscriptions, commandes, _p, demandes) {
    const l = [], prefixe = { souper: "SOUPER", car: "CAR" };
    const code = (p, d) => d ? `${p}-${String(d.id).padStart(4, "0")}` : "";
    for (const a of affiliations) {
      const qui = nom(membres.find((m) => m.id === a.membre_id)), total = Number(a.cotisation ?? 0) + Number(a.montant_equipement ?? 0);
      const base = () => db.from("affiliations");
      if (!a.paye && total > 0) l.push({ nom: qui, noms: qui, objet: `Cotisation ${a.annee}${a.equipement ? ` et ${a.equipement}` : ""}`, montant: total, code: Demandes.codeCotisation(a.annee, a.membre_id),
        payer: (date, mode) => base().update({ paye: true, mode, date_paiement: date }).eq("id", a.id).eq("paye", false).select("id") });
      if (a.carte && !a.carte_payee && Number(a.carte_prix) > 0) l.push({ nom: qui, noms: qui, objet: `Carte FBC ${a.annee}`, montant: Number(a.carte_prix), code: "",
        payer: (date, mode) => base().update({ carte_payee: true, carte_mode: mode, carte_date: date }).eq("id", a.id).eq("carte", true).not("carte_payee", "is", true).select("id") });
    }
    const encaisser = (fonction) => (date, mode, lignes) => db.rpc(fonction, { p_lignes: lignes.map(({ id, montant, reste }) => ({ id, montant, reste })), p_date: date, p_mode: mode });
    const total = (lignes) => arrondi(lignes.reduce((s, x) => s + x.reste, 0));
    for (const r of new Set(inscriptions.filter((i) => !i.attente && i.reste > 0).map((i) => i.reservation))) {
      const g = inscriptions.filter((i) => i.reservation === r && !i.attente).sort((a, b) => a.id - b.id), dus = g.filter((i) => i.reste > 0), tete = g.find((i) => i.membre_id) ?? g[0];
      const ev = evenements.find((e) => e.id === g[0].evenement_id), lignes = dus.sort((a, b) => (b === tete) - (a === tete)).map((i) => ({ id: i.id, texte: nom(i), reste: i.reste }));
      const verse = arrondi(dus.reduce((s, i) => s + i.verse, 0));
      l.push({ nom: nom(tete), noms: g.map(nom).join(" "), objet: `${ev?.nom ?? ""}, ${dus.length} personne${dus.length > 1 ? "s" : ""}${verse ? ` (acompte de ${euros(verse)} déjà reçu)` : ""}`, montant: total(lignes),
        code: code(prefixe[ev?.type], demandes.find((d) => d.reservation === r)), lignes, payer: encaisser("encaisser_inscriptions") });
    }
    const reste = (c) => arrondi(Number(c.prix) * c.quantite - Number(c.montant_paye));
    for (const id of new Set(commandes.filter((c) => c.membre_id && reste(c) > 0).map((c) => c.membre_id))) {
      const dus = commandes.filter((c) => c.membre_id === id && reste(c) > 0), qui = nom(membres.find((m) => m.id === id) ?? dus[0]), lignes = dus.map((c) => ({ id: c.id, texte: `${c.quantite} × ${c.article}, taille ${c.taille}`, reste: reste(c) }));
      l.push({ nom: qui, noms: qui, objet: `Équipements : ${dus.map((c) => `${c.quantite} × ${c.article}`).join(", ")}`, montant: total(lignes), code: code("EQUIP", demandes.find((d) => d.membre_id === id)),
        lignes, payer: encaisser("encaisser_articles") });
    }
    return l.sort((a, b) => ordre.compare(a.nom, b.nom));
  }

  function chercherVirement() {
    const q = simple($("ca-communication").value), compact = q.replace(/[^a-z0-9]/g, ""), mots = q.split(" ").filter(Boolean);
    const vus = q ? attendus.filter((x) => (x.code && compact.includes(simple(x.code).replace(/-/g, ""))) || mots.every((m) => simple(`${x.code} ${x.noms}`).includes(m))) : [];
    $("ca-virements").replaceChildren(...vus.slice(0, 10).map((x) => {
      const li = element("li"), d = element("div"), choix = element("div", "", "deux-boutons"), cases = element("ul", "", "cases"), etiquette = element("label", "Montant à encaisser (€)"), recu = element("input");
      recu.inputMode = "decimal"; recu.maxLength = 12; recu.autocomplete = "off"; recu.value = versTexte(x.montant);
      etiquette.append(recu);
      const choisies = () => x.lignes?.length > 1 ? x.lignes.filter((_, k) => cases.querySelectorAll("input")[k].checked) : x.lignes;
      if (x.lignes?.length > 1) cases.append(...x.lignes.map((y) => {
        const c = element("li"), e = element("label"), k = element("input");
        k.type = "checkbox"; k.checked = true;
        k.addEventListener("change", () => { recu.value = versTexte(arrondi(choisies().reduce((s, z) => s + z.reste, 0))); });
        e.append(k, element("span", `${y.texte} : ${euros(y.reste)}`)); c.append(e);
        return c;
      }));
      for (const [mode, texte] of [["liquide", "Reçu en liquide"], ["banque", "Reçu par banque"]]) {
        const b = element("button", texte);
        b.type = "button";
        b.addEventListener("click", () => noterPaiement(x, mode, recu, choisies()));
        choix.append(b);
      }
      d.append(element("strong", `${x.nom} : ${euros(x.montant)}`), element("span", [x.objet, x.code].filter(Boolean).join(" · ")), cases.children.length ? cases : "", etiquette, choix);
      li.append(d);
      return li;
    }));
    // Un bulletin peut être payé avant que le membre soit affilié pour l'année
    const cotis = compact.match(/cotis(\d{4})(\d{4,})/), m = cotis && fiches.find((x) => x.id === Number(cotis[2]));
    if (q && !vus.length) $("ca-virement-info").textContent = m && !annees.has(`${cotis[1]}|${m.id}`) ? `${nom(m)} n'est pas encore affilié pour ${cotis[1]}. Ouvrez sa fiche, affiliez-le et notez le paiement.` : "Rien à payer sous ce nom ou cette communication. C'est peut-être déjà noté.";
    else if (q) $("ca-virement-info").textContent = "";
  }

  // Partage le montant reçu entre les lignes, dans l'ordre : la dernière servie peut n'avoir qu'un acompte
  function repartir(recu, lignes) {
    let solde = recu;
    return lignes.map((y) => { const montant = arrondi(Math.min(y.reste, solde)); solde = arrondi(solde - montant); return { ...y, montant }; });
  }

  async function noterPaiement(x, mode, champ, lignes) {
    const comment = mode === "banque" ? "par banque" : "en liquide", info = (t) => { $("ca-virement-info").textContent = t; };
    const d = $("ca-date-virement"), recu = lireMontant(champ.value);
    if (!d.value || !d.validity.valid || d.value > aujourdhui()) { info("Indiquez la date du paiement (pas dans le futur)."); d.focus(); return; }
    if (lignes && !lignes.length) { info("Cochez au moins une ligne."); return; }
    if (!recu) { info("Indiquez le montant à encaisser. Exemple : 25 ou 25,50."); champ.focus(); return; }
    const du = lignes ? arrondi(lignes.reduce((s, y) => s + y.reste, 0)) : x.montant, trop = arrondi(recu - du), note = Math.min(recu, du);
    if (!lignes && trop < 0) { info(`${x.objet} : ${euros(du)} à payer. Une cotisation ou une carte se note seulement quand elle est payée en entier.`); champ.focus(); return; }
    const parts = lignes && repartir(note, lignes);
    const detail = trop < 0 ? ["Ce montant ne couvre pas tout. Il sera noté ainsi :", ...parts.map((y) => `• ${y.texte} : ${!y.montant ? `rien, reste ${euros(y.reste)}` : y.montant === y.reste ? `payé (${euros(y.montant)})` : `acompte de ${euros(y.montant)}, reste ${euros(arrondi(y.reste - y.montant))}`}`)].join("\n")
      : trop > 0 ? `C'est ${euros(trop)} de trop. Seuls ${euros(du)} seront notés. Les ${euros(trop)} sont à rendre, ou à noter pour autre chose.`
      : lignes?.length > 1 && lignes.length < x.lignes.length ? `Pour : ${lignes.map((y) => y.texte).join(", ")}.` : "";
    if (!(await demander("Paiement reçu ?", `${x.nom} a payé ${euros(recu)} ${comment} le ${dateFr(d.value)}, pour : ${x.objet}.${detail ? `\n\n${detail}` : ""}`, trop < 0 ? "Noter ce montant" : "Noter comme payé", "Revenir"))) return;
    const { data, error } = await x.payer(d.value, mode, parts?.filter((y) => y.montant));
    const rien = error?.code === "P0001" || (!error && (Array.isArray(data) ? !data.length : !data));
    // S'il y a de l'argent en trop, on garde le nom : ses autres paiements attendus restent visibles
    if (!error && !rien && trop <= 0) $("ca-communication").value = "";
    Membres.charger();
    await charger();
    info(rien ? "Rien n'a été noté : ce paiement vient d'être modifié par un autre responsable. Vérifiez ce qui reste à payer." : error ? messageErreur(error)
      : `${x.nom} : ${euros(note)} notés ${comment}.${trop > 0 ? ` Il y a ${euros(trop)} de trop : à rendre, ou à noter pour autre chose.` : trop < 0 ? ` Reste à payer : ${euros(-trop)}.` : ""}`);
  }

  async function charger() {
    const ceTour = ++tour;
    if (!$("ca-date").value) $("ca-date").value = aujourdhui();
    $("ca-date").max = aujourdhui();
    $("ca-info").textContent = "Chargement de la caisse…";
    const r = await Promise.all(["membres", "affiliations", "evenements", "inscriptions", "commandes", "paiements_commandes", "demandes", "acomptes"].map((t) => lireTout(t)));
    if (ceTour !== tour) return;
    const erreur = r.find((x) => x.error)?.error;
    $("ca-info").textContent = erreur ? messageErreur(erreur) : "";
    if (!erreur) joindreAcomptes(r[3].data, r[7].data);
    recettes = erreur ? [] : rassembler(...r.map((x) => x.data));
    attendus = erreur ? [] : paiementsAttendus(...r.map((x) => x.data));
    fiches = erreur ? [] : r[0].data;
    annees = new Set(erreur ? [] : r[1].data.map((a) => `${a.annee}|${a.membre_id}`));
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
    vider: () => { tour++; recettes = []; attendus = []; fiches = []; annees = new Set(); $("ca-date").value = $("ca-date-virement").value = $("ca-communication").value = $("ca-info").textContent = $("ca-virement-info").textContent = ""; $("ca-virements").replaceChildren(); dessiner(); },
  };
})();
