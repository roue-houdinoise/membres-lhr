"use strict";
// Équipements : commandes des membres, lots envoyés au fournisseur, réceptions, distributions et paiements
const Equipements = (() => {
  const $ = (id) => document.getElementById(id);
  const { simple, euros, versTexte, montant, dateFr, aujourdhui, element, messageErreur, lireTout, demander, quitterSansEnregistrer } = Outils;
  const CHANGE = "Ces données ont été modifiées entre-temps. Fermez cette fenêtre, puis rouvrez-la pour voir la dernière version.";
  const ordre = new Intl.Collator("fr", { sensitivity: "base", numeric: true });
  const TAILLES = ["XS", "S", "M", "L", "XL", "XXL", "3XL"];
  let articles = [], lots = [], commandes = [], lotOuvert = null, sousVue = "commandes", tour = 0;

  // ---------- Calculs sur une ligne ----------
  const nom = (c) => [c.nom, c.prenom].filter(Boolean).join(" ");
  const total = (c) => Number(c.prix) * c.quantite;
  const reste = (c) => Math.round((total(c) - Number(c.montant_paye)) * 100) / 100;
  const lotDe = (c) => lots.find((l) => l.id === c.lot_id);
  const enStock = (c) => c.recu - c.livre;                 // reçu, pas encore remis au membre
  const attendu = (c) => c.quantite - c.recu;              // pas encore reçu du fournisseur
  const envoye = (c) => !!lotDe(c)?.date_commande;
  const somme = (l, f) => l.reduce((s, c) => s + f(c), 0);
  const s = (n) => n > 1 ? "s" : "";
  const libelle = (c) => `${c.quantite} × ${c.article}, taille ${c.taille}`;
  const parMembre = (a, b) => ordre.compare(a.nom, b.nom) || ordre.compare(a.prenom ?? "", b.prenom ?? "") || (a.membre_id ?? 0) - (b.membre_id ?? 0) || a.date_commande.localeCompare(b.date_commande) || a.id - b.id;
  const rangTaille = (t) => { const i = TAILLES.indexOf(t.toUpperCase()); return i < 0 ? 99 : i; };
  const rangArticle = (n) => articles.find((a) => a.nom === n)?.ordre ?? 999;
  const parArticle = (a, b) => rangArticle(a.article) - rangArticle(b.article) || ordre.compare(a.article, b.article) || rangTaille(a.taille) - rangTaille(b.taille) || ordre.compare(a.taille, b.taille);

  function suivi(c) {
    const l = lotDe(c), q = c.quantite;
    if (!l) return ["À commander au fournisseur", ""];
    if (c.livre === q) return [`Distribué${c.date_livraison ? ` le ${dateFr(c.date_livraison)}` : ""}`, "paye"];
    if (enStock(c) > 0) return [q === 1 ? "Reçu, à distribuer" : `Reçu ${c.recu} sur ${q}, ${enStock(c)} à distribuer`, "apayer"];
    if (c.recu) return [`Reçu et distribué ${c.livre} sur ${q}, le reste est attendu`, ""];
    return [l.date_commande ? `Commandé au fournisseur le ${dateFr(l.date_commande)}` : "Lot en préparation", ""];
  }
  function paiement(c) {
    if (reste(c) <= 0) return ["Payé" + (c.date_paiement ? ` le ${dateFr(c.date_paiement)}` : ""), "paye"];
    return Number(c.montant_paye) > 0 ? [`Payé en partie : ${euros(c.montant_paye)}, reste ${euros(reste(c))}`, "apayer"] : [`À payer : ${euros(total(c))}`, "apayer"];
  }

  // ---------- Affichage ----------
  const bouton = (texte, action, classe) => { const b = element("button", texte, classe); b.type = "button"; b.addEventListener("click", action); return b; };
  const compteur = (titre, valeur) => { const d = element("div"); d.append(element("dt", titre), element("dd", String(valeur))); return d; };
  const champEtiquete = (c, etiquette) => { c.setAttribute("aria-label", etiquette); return c; };

  async function charger() {
    const ceTour = ++tour;
    if (!articles.length && !$("eq-info").textContent) $("eq-info").textContent = "Chargement des équipements…";
    const [a, l, c] = await Promise.all([lireTout("articles"), lireTout("lots"), lireTout("commandes")]);
    if (ceTour !== tour) return false;
    const erreur = a.error || l.error || c.error;
    if (erreur) { $("eq-info").textContent = messageErreur(erreur); return false; }
    if ($("eq-info").textContent.startsWith("Chargement")) $("eq-info").textContent = "";
    articles = a.data.sort((x, y) => x.ordre - y.ordre || ordre.compare(x.nom, y.nom)); lots = l.data; commandes = c.data;
    if (lotOuvert) lotOuvert = lots.find((x) => x.id === lotOuvert.id) ?? null;
    const choisi = $("eq-f-lot").value;
    $("eq-f-lot").replaceChildren(new Option("Tous", ""), new Option("Sans lot", "sans"), ...[...lots].sort((x, y) => y.id - x.id).map((x) => new Option(x.nom, x.id)));
    $("eq-f-lot").value = [...$("eq-f-lot").options].some((o) => o.value === choisi) ? choisi : "";
    dessiner();
    return true;
  }

  function dessiner() {
    for (const v of ["commandes", "lots", "catalogue"]) {
      $("eq-vue-" + v).hidden = v !== sousVue;
      $("eq-onglet-" + v).setAttribute("aria-pressed", String(v === sousVue));
    }
    ({ commandes: dessinerCommandes, lots: dessinerLots, catalogue: dessinerCatalogue })[sousVue]();
  }

  function ligneBouton(c, avecNom) {
    const [t1, k1] = suivi(c), [t2, k2] = paiement(c), l = lotDe(c), b = bouton("", () => ouvrirLigne(c));
    b.append(element("strong", avecNom ? nom(c) : libelle(c)), avecNom ? element("span", libelle(c)) : "",
      element("span", `Commandé par le membre le ${dateFr(c.date_commande)} · ${l ? `lot : ${l.nom}` : "pas encore dans un lot"}`),
      element("span", t1, "etat " + k1), element("span", t2, "etat " + k2), c.remarque ? element("span", c.remarque) : "");
    return b;
  }

  function filtrees() {
    const mots = simple($("eq-recherche").value).split(" ").filter(Boolean), e = $("eq-f-etat").value, l = $("eq-f-lot").value;
    return commandes.filter((c) => mots.every((m) => simple(`${nom(c)} ${c.article} ${c.taille}`).includes(m)) &&
      (!l || (l === "sans" ? !c.lot_id : String(c.lot_id) === l)) &&
      (!e || { commander: !c.lot_id, attendu: envoye(c) && attendu(c) > 0, distribuer: enStock(c) > 0, distribue: c.livre === c.quantite, apayer: reste(c) > 0 && !Number(c.montant_paye), partiel: reste(c) > 0 && Number(c.montant_paye) > 0, paye: reste(c) <= 0 }[e]));
  }

  function dessinerCommandes() {
    $("eq-compteurs").replaceChildren(compteur("À commander", somme(commandes.filter((c) => !c.lot_id), (c) => c.quantite)),
      compteur("Attendus du fournisseur", somme(commandes.filter(envoye), attendu)), compteur("Reçus, à distribuer", somme(commandes, enStock)),
      compteur("Reste à payer", euros(somme(commandes, reste))));
    const vues = filtrees().sort(parMembre), groupes = new Map();
    for (const c of vues) { const k = c.membre_id ?? nom(c); groupes.set(k, [...(groupes.get(k) ?? []), c]); }
    $("eq-liste").replaceChildren(...[...groupes.values()].map((g) => {
      const li = element("li", "", "groupe-membre"), du = somme(g, reste);
      li.append(bouton(`${nom(g[0])}${du > 0 ? ` – reste ${euros(du)}` : ""}`, () => ouvrirMembre(g[0]), "nom-membre"), ...g.map((c) => ligneBouton(c, false)));
      return li;
    }));
    $("eq-vide").hidden = vues.length > 0;
    $("eq-vide").textContent = commandes.length ? "Aucune commande ne correspond à ces filtres." : "Aucune commande pour l'instant.";
    $("eq-i-distribuer").disabled = !commandes.some((c) => enStock(c) > 0);
    $("eq-i-payer").disabled = !commandes.some((c) => reste(c) > 0);
    $("eq-i-commander").disabled = !commandes.some((c) => !c.lot_id);
  }

  const duLot = (l) => commandes.filter((c) => c.lot_id === l.id);
  function etatLot(l) {
    const g = duLot(l), q = somme(g, (c) => c.quantite), r = somme(g, (c) => c.recu);
    if (!l.date_commande) return ["En préparation, pas encore commandé", ""];
    if (!r) return [`Commandé le ${dateFr(l.date_commande)}, rien reçu`, "apayer"];
    return r < q ? [`Reçu en partie : ${r} sur ${q}`, "apayer"] : ["Tout est reçu", "paye"];
  }

  // Quantités par article et par taille
  function recapituler(liste) {
    const m = new Map();
    for (const c of liste) {
      const k = JSON.stringify([c.article, simple(c.taille)]), x = m.get(k) ?? { article: c.article, taille: c.taille, quantite: 0, recu: 0 };
      x.quantite += c.quantite; x.recu += c.recu; m.set(k, x);
    }
    return [...m.values()].sort(parArticle);
  }

  function dessinerLots() {
    $("eq-lots-tous").hidden = !!lotOuvert;
    $("eq-lot").hidden = !lotOuvert;
    if (!lotOuvert) {
      const n = somme(commandes.filter((c) => !c.lot_id), (c) => c.quantite);
      $("eq-attente").textContent = n ? `${n} article${s(n)} commandé${s(n)} par les membres attend${n > 1 ? "ent" : ""} d'être mis dans un lot.` : "Toutes les commandes des membres sont dans un lot.";
      $("eq-lot-nouveau").disabled = !n;
      $("eq-lots").replaceChildren(...[...lots].sort((a, b) => b.id - a.id).map((l) => {
        const li = element("li"), [t, k] = etatLot(l), q = somme(duLot(l), (c) => c.quantite), b = bouton("", () => { lotOuvert = l; $("eq-info").textContent = ""; dessiner(); window.scrollTo(0, 0); });
        b.append(element("strong", l.nom), element("span", `${q} article${s(q)}`), element("span", t, "etat " + k));
        li.append(b);
        return li;
      }));
      return;
    }
    const l = lotOuvert, g = duLot(l), [t] = etatLot(l), manque = somme(g, attendu);
    $("eq-lot-nom").textContent = l.nom;
    $("eq-lot-resume").textContent = [t, l.remarque].filter(Boolean).join("\n");
    $("eq-lot-compteurs").replaceChildren(compteur("Articles", somme(g, (c) => c.quantite)), compteur("Reçus", somme(g, (c) => c.recu)), compteur("Manquants", manque), compteur("À distribuer", somme(g, enStock)));
    $("eq-recevoir").disabled = !l.date_commande || !manque;
    $("eq-recevoir").textContent = l.date_commande ? "Noter une réception" : "Indiquez d'abord la date de commande";
    $("eq-l-manquants").disabled = !manque || !l.date_commande;
    $("eq-l-fournisseur").disabled = $("eq-l-membres").disabled = !g.length;
    $("eq-lot-articles").replaceChildren(...recapituler(g).map((x) => {
      const li = element("li"), d = element("div");
      d.append(element("strong", `${x.article}, taille ${x.taille}`), element("span", `Commandé : ${x.quantite} · reçu : ${x.recu}${x.recu < x.quantite ? ` · manque : ${x.quantite - x.recu}` : ""}`, "etat " + (x.recu < x.quantite ? "apayer" : "paye")));
      li.append(d);
      return li;
    }));
    $("eq-lot-lignes").replaceChildren(...[...g].sort(parMembre).map((c) => { const li = element("li"); li.append(ligneBouton(c, true)); return li; }));
  }

  function dessinerCatalogue() {
    $("eq-articles").replaceChildren(...articles.map((a) => {
      const li = element("li"), b = bouton("", () => ouvrirArticle(a));
      b.append(element("strong", a.nom), element("span", euros(a.prix)), a.actif ? "" : element("span", "N'est plus proposé", "etat apayer"));
      li.append(b);
      return li;
    }));
  }

  // ---------- Outils communs aux fenêtres ----------
  const fenetres = {};
  // Chaque fenêtre : { f: formulaire, depart, photo } ; préfixe commun des identifiants
  function fenetre(p, enregistrer) {
    const f = $(p + "-form"), o = fenetres[p] = { f, c: f.elements, depart: "" };
    o.photo = () => JSON.stringify([...new FormData(f)]);
    o.ouvrir = () => { $(p + "-erreur").textContent = ""; o.depart = o.photo(); $(p + "-dialogue").showModal(); $(p + "-dialogue").scrollTop = 0; };
    o.fermer = () => $(p + "-dialogue").close();
    o.ouverte = () => $(p + "-dialogue").open;
    o.occupe = (oui) => { for (const b of f.querySelectorAll(".actions button")) b.disabled = oui; };
    o.erreur = (champ, texte) => { $(p + "-erreur").textContent = texte; champ?.focus(); return null; };
    o.quitter = async () => { if (o.photo() !== o.depart && !(await quitterSansEnregistrer())) return; o.fermer(); };
    // Envoie une demande à la base ; renvoie vrai si elle a réussi
    o.envoyer = async (requete, messages = {}) => {
      $(p + "-erreur").textContent = "";
      o.occupe(true);
      const { data, error } = await requete();
      o.occupe(false);
      if (!o.ouverte()) return false;
      const texte = error ? messages[error.code] ?? messageErreur(error) : Array.isArray(data) && !data.length ? CHANGE : "";
      if (texte) { $(p + "-erreur").textContent = texte; charger(); return false; }
      o.fermer();
      return { data };
    };
    const occupee = () => f.querySelector(".actions button").disabled;
    f.addEventListener("submit", (e) => { e.preventDefault(); if (!occupee()) enregistrer(o); });
    $(p + "-annuler").addEventListener("click", o.quitter);
    $(p + "-dialogue").addEventListener("cancel", (e) => { e.preventDefault(); if (!occupee()) o.quitter(); });
    return o;
  }
  const fini = (texte) => { $("eq-info").textContent = texte; charger(); };
  function dateOk(o, champ, quoi) {
    if (!champ.value || !champ.validity.valid) return o.erreur(champ, `Indiquez la date ${quoi}.`);
    if (champ.value > aujourdhui()) return o.erreur(champ, `La date ${quoi} est dans le futur.`);
    return champ.value;
  }
  const entier = (texte, min, max) => /^\d{1,3}$/.test(texte.trim()) && Number(texte) >= min && Number(texte) <= max ? Number(texte) : NaN;

  // ---------- Nouvelle commande d'un membre ----------
  let acheteur = null;
  const nc = fenetre("nc", enregistrerCommande);

  function ouvrirCommande(m = null) {
    nc.f.reset();
    $("nc-lignes").replaceChildren();
    nc.c.date.value = aujourdhui();
    choisirAcheteur(m);
    ajouterArticle(); calculer();
    nc.ouvrir();
  }
  function choisirAcheteur(m) {
    acheteur = m;
    $("nc-acheteur").textContent = m ? `${m.nom} ${m.prenom}` : "";
    $("nc-choix").hidden = !!m; $("nc-changer").hidden = !m;
    nc.c.recherche.value = ""; chercher();
  }
  function chercher() {
    const mots = simple(nc.c.recherche.value).split(" ").filter(Boolean);
    const t = mots.length ? Membres.liste().filter((m) => mots.every((x) => simple(m.nom + " " + m.prenom).includes(x))) : [];
    $("nc-resultats").replaceChildren(...t.slice(0, 8).map((m) => bouton(`${m.nom} ${m.prenom}`, () => choisirAcheteur(m))), mots.length && !t.length ? element("p", "Aucun membre à ce nom.", "aide") : "");
  }
  function ajouterArticle() {
    const d = element("div", "", "personne"), a = element("select"), t = element("input"), q = element("input");
    a.append(new Option("Article à choisir", ""), ...articles.filter((x) => x.actif).map((x) => new Option(`${x.nom} : ${euros(x.prix)}`, x.id)));
    t.setAttribute("list", "eq-tailles"); t.placeholder = "Taille"; t.maxLength = 20; t.autocomplete = "off";
    q.type = "number"; q.min = 1; q.max = 99; q.value = 1; q.inputMode = "numeric";
    a.name = "article"; t.name = "taille"; q.name = "quantite";
    const deux = element("div", "", "deux-boutons");
    deux.append(champEtiquete(t, "Taille"), champEtiquete(q, "Quantité"));
    d.append(champEtiquete(a, "Article"), deux, bouton("Retirer", () => { d.remove(); calculer(); }, "discret"));
    $("nc-lignes").append(d);
  }
  const lignesSaisies = () => [...$("nc-lignes").children].map((d) => { const a = d.querySelector("select"), [t, q] = d.querySelectorAll("input"); return { a, t, q, article: articles.find((x) => String(x.id) === a.value) }; });
  function calculer() {
    const l = lignesSaisies();
    $("nc-total").textContent = l.length ? `Total : ${euros(somme(l, (x) => Number(x.article?.prix ?? 0) * (entier(x.q.value, 1, 99) || 0)))}` : "";
    $("nc-bloc-mode").hidden = nc.c.paye.value !== "oui";
  }
  async function enregistrerCommande(o) {
    if (!acheteur) return o.erreur(o.c.recherche, "Choisissez le membre qui commande.");
    const date = dateOk(o, o.c.date, "de la commande"), l = lignesSaisies();
    if (!date) return;
    if (!l.length) return o.erreur($("nc-ajouter"), "Ajoutez au moins un article.");
    for (const x of l) {
      if (!x.article) return o.erreur(x.a, "Choisissez l'article.");
      if (!x.t.value.trim()) return o.erreur(x.t, "Indiquez la taille. Écrivez « Unique » s'il n'y en a pas.");
      if (Number.isNaN(entier(x.q.value, 1, 99))) return o.erreur(x.q, "La quantité n'est pas valide.");
    }
    const paye = o.c.paye.value === "oui";
    if (paye && !o.c.mode.value) return o.erreur(o.c.mode, "Indiquez si le paiement est en liquide ou par banque.");
    const m = acheteur, lignes = l.map((x) => ({
      membre_id: m.id, nom: m.nom, prenom: m.prenom, article: x.article.nom, prix: x.article.prix, taille: taillePropre(x.t.value), quantite: Number(x.q.value), date_commande: date,
      montant_paye: paye ? Number(x.article.prix) * Number(x.q.value) : 0, mode: paye ? o.c.mode.value : null, date_paiement: paye ? aujourdhui() : null, remarque: o.c.remarque.value.trim() || null,
    }));
    if (await o.envoyer(() => db.from("commandes").insert(lignes).select("id"))) fini(`Commande de ${m.nom} ${m.prenom} enregistrée.`);
  }
  // « xl » et « XL » sont la même taille
  const taillePropre = (t) => TAILLES.find((x) => simple(x) === simple(t)) ?? t.trim();

  // ---------- Un article commandé ----------
  let ligne = null;
  const li = fenetre("lc", enregistrerLigne);

  function ouvrirLigne(c) {
    ligne = c;
    li.f.reset();
    $("lc-titre").textContent = nom(c);
    $("lc-article").textContent = c.article;
    li.c.lot.replaceChildren(new Option("Pas encore dans un lot", ""), ...[...lots].sort((a, b) => b.id - a.id).map((l) => new Option(l.nom + (l.date_commande ? ` (commandé le ${dateFr(l.date_commande)})` : " (en préparation)"), l.id)));
    for (const k of ["taille", "quantite", "date_commande", "recu", "date_reception", "livre", "date_livraison", "mode", "date_paiement", "remarque"]) li.c[k].value = c[k] ?? "";
    li.c.prix.value = versTexte(c.prix); li.c.montant_paye.value = versTexte(c.montant_paye); li.c.lot.value = c.lot_id ?? "";
    montrerLigne();
    li.ouvrir();
  }
  function montrerLigne() {
    const prix = montant(li.c.prix.value), q = entier(li.c.quantite.value, 1, 99), p = montant(li.c.montant_paye.value);
    $("lc-total").textContent = Number.isNaN(q) || !(prix >= 0) || prix === null ? "" : `Total : ${euros(prix * q)}` + (p >= 0 ? ` · reste à payer : ${euros(Math.max(0, prix * q - (p ?? 0)))}` : "");
  }
  async function enregistrerLigne(o) {
    const c = o.c, prix = montant(c.prix.value), paye = montant(c.montant_paye.value) ?? 0, q = entier(c.quantite.value, 1, 99);
    const recu = entier(c.recu.value || "0", 0, 99), livre = entier(c.livre.value || "0", 0, 99), date = dateOk(o, c.date_commande, "de la commande");
    if (!date) return;
    if (!c.taille.value.trim()) return o.erreur(c.taille, "Indiquez la taille.");
    if (Number.isNaN(q)) return o.erreur(c.quantite, "La quantité n'est pas valide.");
    if (prix === null || Number.isNaN(prix)) return o.erreur(c.prix, "Le prix n'est pas valide. Exemple : 55 ou 55,50.");
    if (Number.isNaN(recu) || recu > q) return o.erreur(c.recu, `Le nombre reçu doit être entre 0 et ${q}.`);
    if (recu && !lots.find((l) => String(l.id) === c.lot.value)?.date_commande) return o.erreur(c.lot, "Un article reçu doit appartenir à un lot commandé au fournisseur.");
    if (Number.isNaN(livre) || livre > recu) return o.erreur(c.livre, "On ne peut pas distribuer plus que ce qui est reçu.");
    if (Number.isNaN(paye)) return o.erreur(c.montant_paye, "Le montant payé n'est pas valide. Exemple : 20 ou 20,50.");
    if (paye > prix * q) return o.erreur(c.montant_paye, `Le montant payé dépasse le total (${euros(prix * q)}).`);
    if (paye && !c.mode.value) return o.erreur(c.mode, "Indiquez si le paiement est en liquide ou par banque.");
    for (const [k, oui, quoi] of [["date_reception", recu, "de réception"], ["date_livraison", livre, "de distribution"], ["date_paiement", paye, "de paiement"]])
      if (oui && !dateOk(o, c[k], quoi)) return;
    const x = ligne, v = {
      taille: taillePropre(c.taille.value), quantite: q, prix, date_commande: date, lot_id: c.lot.value ? Number(c.lot.value) : null, recu, date_reception: recu ? c.date_reception.value : null,
      livre, date_livraison: livre ? c.date_livraison.value : null, montant_paye: paye, mode: paye ? c.mode.value : null, date_paiement: paye ? c.date_paiement.value : null, remarque: c.remarque.value.trim() || null,
    };
    if (await o.envoyer(() => db.from("commandes").update(v).eq("id", x.id).eq("modifie_le", x.modifie_le).select("id"))) fini(`${nom(x)} : enregistré.`);
  }
  async function supprimerLigne() {
    const c = ligne, deja = Number(c.montant_paye) > 0;
    if (!(await demander("Supprimer cet article ?", `${libelle(c)}, commandé par ${nom(c)}, sera effacé définitivement${deja ? `, avec le paiement de ${euros(c.montant_paye)}. Pensez à rembourser le membre si nécessaire` : ""}.`, "Supprimer", "Garder", true))) return;
    if (await li.envoyer(() => db.from("commandes").delete().eq("id", c.id))) fini("Article supprimé.");
  }

  // ---------- Tous les articles d'un membre ----------
  let client = null;
  const mb = fenetre("mb", () => {});
  const duMembre = (c) => commandes.filter((x) => c.membre_id ? x.membre_id === c.membre_id : !x.membre_id && nom(x) === nom(c)).sort(parMembre);

  function ouvrirMembre(c) {
    client = c;
    mb.f.reset();
    $("mb-titre").textContent = nom(c);
    const l = duMembre(c);
    $("mb-resume").textContent = `${somme(l, enStock)} à distribuer · reste à payer : ${euros(somme(l, reste))}`;
    $("mb-lignes").replaceChildren(...l.map((x) => {
      const i = element("li"), lab = element("label"), k = element("input"), t = element("span");
      k.type = "checkbox"; k.value = x.id; k.name = "id";
      t.append(element("strong", libelle(x)), element("span", suivi(x)[0]), element("span", paiement(x)[0]));
      lab.append(k, t); i.append(lab);
      return i;
    }));
    mb.c.date.value = aujourdhui();
    $("mb-nouvelle").hidden = !c.membre_id || !Membres.liste().some((m) => m.id === c.membre_id);
    mb.ouvrir();
  }
  const coches = () => duMembre(client).filter((x) => $("mb-lignes").querySelector(`input[value="${x.id}"]`)?.checked);
  async function remettre() {
    const l = coches().filter((x) => enStock(x) > 0), c = client;
    if (!l.length) return mb.erreur(null, "Cochez au moins un article reçu et pas encore distribué.");
    const date = dateOk(mb, mb.c.date, "de distribution");
    if (!date) return;
    if (await mb.envoyer(() => db.rpc("livrer_articles", { p_ids: l.map((x) => x.id), p_date: date }))) fini(`${nom(c)} : ${l.length} article${s(l.length)} distribué${s(l.length)}.`);
  }
  async function solder() {
    const l = coches().filter((x) => reste(x) > 0), c = client;
    if (!l.length) return mb.erreur(null, "Cochez au moins un article qui n'est pas entièrement payé.");
    if (!mb.c.mode.value) return mb.erreur(mb.c.mode, "Indiquez si le paiement est en liquide ou par banque.");
    const date = dateOk(mb, mb.c.date, "de paiement");
    if (!date) return;
    const t = somme(l, reste);
    if (await mb.envoyer(() => db.rpc("payer_articles", { p_ids: l.map((x) => x.id), p_date: date, p_mode: mb.c.mode.value }))) fini(`${nom(c)} : ${euros(t)} reçus.`);
  }

  // ---------- Lots ----------
  let lotModifie = null;
  const lo = fenetre("lo", enregistrerLot);

  function ouvrirLot(l) {
    lotModifie = l;
    lo.f.reset();
    $("lo-titre").textContent = l ? "Modifier le lot" : "Nouveau lot";
    lo.c.nom.value = l?.nom ?? `Lot ${new Intl.DateTimeFormat("fr-BE", { month: "long", year: "numeric" }).format(new Date())}`;
    lo.c.date.value = l ? l.date_commande ?? "" : aujourdhui();
    lo.c.remarque.value = l?.remarque ?? "";
    const libres = commandes.filter((c) => !c.lot_id).sort(parMembre);
    $("lo-choix").hidden = !libres.length;
    $("lo-choix-titre").textContent = l ? "Ajouter à ce lot" : "Articles à mettre dans ce lot";
    $("lo-lignes").replaceChildren(...libres.map((c) => {
      const i = element("li"), lab = element("label"), k = element("input"), t = element("span");
      k.type = "checkbox"; k.value = c.id; k.name = "id"; k.checked = !l;
      t.append(element("strong", nom(c)), element("span", `${libelle(c)} · ${dateFr(c.date_commande)}`));
      lab.append(k, t); i.append(lab);
      return i;
    }));
    $("lo-supprimer").hidden = !l;
    lo.ouvrir();
  }
  async function enregistrerLot(o) {
    const n = o.c.nom.value.trim(), ids = [...$("lo-lignes").querySelectorAll("input:checked")].map((x) => Number(x.value)), l = lotModifie;
    if (!n) return o.erreur(o.c.nom, "Donnez un nom au lot.");
    if (lots.some((x) => x.id !== l?.id && simple(x.nom) === simple(n))) return o.erreur(o.c.nom, "Un autre lot porte déjà ce nom.");
    if (o.c.date.value && !dateOk(o, o.c.date, "de la commande au fournisseur")) return;
    if (!l && !ids.length) return o.erreur(null, "Cochez au moins un article.");
    if (l && !o.c.date.value && duLot(l).some((c) => c.recu)) return o.erreur(o.c.date, "Des articles de ce lot sont déjà reçus : gardez la date de commande.");
    const date = o.c.date.value || null, remarque = o.c.remarque.value.trim() || null;
    const messages = { P0001: "Un autre responsable vient de mettre un de ces articles dans un lot. Fermez cette fenêtre, puis recommencez.", 23505: "Un autre lot porte déjà ce nom." };
    if (!l) {
      const r = await o.envoyer(() => db.rpc("creer_lot", { p_nom: n, p_date: date, p_remarque: remarque, p_lignes: ids }), messages);
      if (!r) return;
      sousVue = "lots"; lotOuvert = { id: r.data, nom: n, date_commande: date, remarque };
      return fini(`« ${n} » créé avec ${ids.length} ligne${s(ids.length)}.`);
    }
    const ok = await o.envoyer(async () => {
      const r = await db.from("lots").update({ nom: n, date_commande: date, remarque }).eq("id", l.id).eq("modifie_le", l.modifie_le).select("id");
      if (r.error || !r.data.length || !ids.length) return r;
      return db.from("commandes").update({ lot_id: l.id }).in("id", ids).is("lot_id", null).select("id");
    }, messages);
    if (ok) fini("Lot enregistré.");
  }
  async function supprimerLot() {
    const l = lotModifie;
    if (duLot(l).some((c) => c.recu)) return lo.erreur(null, "Des articles de ce lot sont déjà reçus : il ne peut plus être supprimé.");
    if (!(await demander(`Supprimer « ${l.nom} » ?`, "Les commandes des membres sont conservées : elles redeviennent « à commander au fournisseur ».", "Supprimer le lot", "Garder", true))) return;
    if (await lo.envoyer(() => db.from("lots").delete().eq("id", l.id))) { lotOuvert = null; fini(`« ${l.nom} » est supprimé.`); }
  }

  // ---------- Réception ----------
  const rc = fenetre("rc", enregistrerReception);
  function ouvrirReception() {
    rc.f.reset();
    $("rc-titre").textContent = `Réception – ${lotOuvert.nom}`;
    rc.c.date.value = aujourdhui();
    $("rc-lignes").replaceChildren(...duLot(lotOuvert).filter((c) => attendu(c) > 0).sort((a, b) => parArticle(a, b) || a.date_commande.localeCompare(b.date_commande) || a.id - b.id).map((c) => {
      const i = element("li"), t = element("span"), n = element("input");
      t.append(element("strong", `${c.article}, taille ${c.taille}`), element("span", `${nom(c)} · attendu : ${attendu(c)}`));
      n.type = "number"; n.min = 0; n.max = attendu(c); n.value = 0; n.name = "nombre"; n.inputMode = "numeric"; n.dataset.id = c.id;
      i.append(t, champEtiquete(n, `Reçus pour ${nom(c)}, ${c.article}`));
      return i;
    }));
    compterReception();
    rc.ouvrir();
  }
  const saisis = () => [...$("rc-lignes").querySelectorAll("input")];
  function compterReception() {
    const n = saisis().reduce((x, i) => x + (entier(i.value || "0", 0, 99) || 0), 0), m = saisis().reduce((x, i) => x + Number(i.max), 0);
    $("rc-total").textContent = `${n} article${s(n)} reçu${s(n)} sur ${m} attendu${s(m)}.`;
  }
  async function enregistrerReception(o) {
    const date = dateOk(o, o.c.date, "de réception");
    if (!date) return;
    for (const i of saisis()) if (Number.isNaN(entier(i.value || "0", 0, Number(i.max)))) return o.erreur(i, `Indiquez un nombre entre 0 et ${i.max}.`);
    const l = saisis().map((i) => ({ id: Number(i.dataset.id), nombre: Number(i.value || 0) })).filter((x) => x.nombre);
    if (!l.length) return o.erreur(saisis()[0], "Indiquez le nombre d'articles reçus.");
    const n = l.reduce((x, y) => x + y.nombre, 0);
    if (await o.envoyer(() => db.rpc("recevoir_articles", { p_lignes: l, p_date: date }), { 23514: "Un autre responsable vient de noter une réception. Fermez cette fenêtre, puis rouvrez-la." }))
      fini(`${n} article${s(n)} reçu${s(n)}. ${n > 1 ? "Ils sont" : "Il est"} maintenant à distribuer.`);
  }

  // ---------- Catalogue ----------
  let articleOuvert = null;
  const ar = fenetre("ar", enregistrerArticle);
  function ouvrirArticle(a) {
    articleOuvert = a;
    ar.f.reset();
    $("ar-titre").textContent = a ? "Modifier l'article" : "Nouvel article";
    ar.c.nom.value = a?.nom ?? ""; ar.c.prix.value = versTexte(a?.prix); ar.c.actif.value = a && !a.actif ? "non" : "oui";
    ar.ouvrir();
  }
  async function enregistrerArticle(o) {
    const n = o.c.nom.value.trim(), prix = montant(o.c.prix.value), a = articleOuvert;
    if (!n) return o.erreur(o.c.nom, "Donnez un nom à l'article.");
    if (prix === null || Number.isNaN(prix)) return o.erreur(o.c.prix, "Le prix n'est pas valide. Exemple : 55 ou 55,50.");
    const v = { nom: n, prix, actif: o.c.actif.value === "oui" };
    if (!a) v.ordre = Math.max(0, ...articles.map((x) => x.ordre)) + 1;
    if (await o.envoyer(() => a ? db.from("articles").update(v).eq("id", a.id).select("id") : db.from("articles").insert(v).select("id"), { 23505: "Un article porte déjà ce nom." })) fini("Catalogue enregistré.");
  }

  // ---------- Listes à imprimer ----------
  const telephone = (c) => { const m = Membres.liste().find((x) => x.id === c.membre_id); return m ? m.gsm || m.telephone || "" : ""; };
  const imprimerListe = (titre, sousTitre, ...contenu) => Listes.libre("La Roue Houdinoise", titre, sousTitre, $("eq-papier").value, ...contenu);
  const situation = () => `Situation au ${dateFr(aujourdhui())}`;
  const gras = (...cellules) => ({ cellules, classe: "gras" });
  // Le nom n'est écrit que sur la première ligne de chaque membre
  function rangees(liste, cellules) {
    let avant = null;
    return [...liste].sort(parMembre).map((c) => { const k = c.membre_id ?? nom(c), premier = k !== avant; avant = k; return { cellules: cellules(c, premier), classe: premier ? "tete" : "" }; });
  }
  const D = "droite", C = "centre";

  function listeDistribuer(liste, sousTitre) {
    imprimerListe("Reçu, à distribuer aux membres", sousTitre, Listes.tableau([["Membre", 22], ["Téléphone", 13], ["Article", 25], ["Taille", 8, C], ["Nb", 6, C], ["Reste à payer", 13, D], ["Signature", 13]],
      [...rangees(liste, (c, p) => [p ? nom(c) : "", p ? telephone(c) : "", c.article, c.taille, enStock(c), reste(c) > 0 ? euros(reste(c)) : "payé", ""]), gras("Total", "", "", "", somme(liste, enStock), euros(somme(liste, reste)), "")]));
  }
  function listePayer() {
    const l = commandes.filter((c) => reste(c) > 0);
    imprimerListe("Équipements à payer", situation(), Listes.tableau([["Membre", 21], ["Téléphone", 13], ["Article", 24], ["Reçu", 8, C], ["Total", 11, D], ["Payé", 11, D], ["Reste", 12, D]],
      [...rangees(l, (c, p) => [p ? nom(c) : "", p ? telephone(c) : "", `${libelle(c)}`, `${c.recu}/${c.quantite}`, euros(total(c)), euros(c.montant_paye), euros(reste(c))]),
        gras("Total", "", "", "", euros(somme(l, total)), euros(somme(l, (c) => Number(c.montant_paye))), euros(somme(l, reste)))]));
  }
  function listeCommander() {
    const l = commandes.filter((c) => !c.lot_id);
    imprimerListe("Commandes des membres à envoyer au fournisseur", situation(), recapitulatif(l), element("h2", "Par membre"),
      Listes.tableau([["Membre", 30], ["Date", 14], ["Article", 38], ["Taille", 10, C], ["Nb", 8, C]], rangees(l, (c, p) => [p ? nom(c) : "", dateFr(c.date_commande), c.article, c.taille, c.quantite])));
  }
  const recapitulatif = (l) => Listes.tableau([["Article", 60], ["Taille", 20, C], ["Quantité", 20, C]], [...recapituler(l).map((x) => ({ cellules: [x.article, x.taille, x.quantite] })), gras("Total", "", somme(l, (c) => c.quantite))]);
  const dateLot = (l) => `${l.nom} – ${l.date_commande ? `commandé le ${dateFr(l.date_commande)}` : "en préparation"}`;
  function listeFournisseur() { imprimerListe("Commande au fournisseur", dateLot(lotOuvert), recapitulatif(duLot(lotOuvert))); }
  function listeLotMembres() {
    const l = duLot(lotOuvert);
    imprimerListe("Contenu du lot par membre", `${dateLot(lotOuvert)} · ${situation()}`, Listes.tableau([["Membre", 22], ["Date", 12], ["Article", 25], ["Taille", 8, C], ["Nb", 6, C], ["Reçu", 7, C], ["Remis", 8, C], ["Reste à payer", 12, D]],
      [...rangees(l, (c, p) => [p ? nom(c) : "", dateFr(c.date_commande), c.article, c.taille, c.quantite, c.recu, c.livre, reste(c) > 0 ? euros(reste(c)) : "payé"]),
        gras("Total", "", "", "", somme(l, (c) => c.quantite), somme(l, (c) => c.recu), somme(l, (c) => c.livre), euros(somme(l, reste)))]));
  }
  function listeManquants() {
    const l = duLot(lotOuvert).filter((c) => attendu(c) > 0);
    imprimerListe("Articles pas encore reçus", `${dateLot(lotOuvert)} · ${situation()}`, Listes.tableau([["Article", 60], ["Taille", 20, C], ["Manque", 20, C]],
      [...recapituler(l).map((x) => ({ cellules: [x.article, x.taille, x.quantite - x.recu] })), gras("Total", "", somme(l, attendu))]),
    element("h2", "Membres concernés"), Listes.tableau([["Membre", 34], ["Article", 40], ["Taille", 14, C], ["Manque", 12, C]], rangees(l, (c, p) => [p ? nom(c) : "", c.article, c.taille, attendu(c)])));
  }

  // Bon de commande vide, à remplir à la main par un membre
  async function bonVide() {
    const reglement = await Bulletins.paiement();
    const vides = Array.from({ length: 2 }, () => ({ cellules: ["", "", "", "", ""], classe: "haute" }));
    imprimerListe("Bon de commande d'équipements", "", Listes.tableau([["Nom et prénom", 65], ["Date", 35]], [{ cellules: ["", ""], classe: "haute" }]), element("h2", "Articles"),
      Listes.tableau([["Article", 44], ["Prix", 14, D], ["Taille", 14, C], ["Quantité", 13, C], ["Total", 15, D]],
        [...articles.filter((a) => a.actif).map((a) => ({ cellules: [a.nom, euros(a.prix), "", "", ""], classe: "haute" })), ...vides, { cellules: ["Total", "", "", "", ""], classe: "gras haute" }]),
      element("p", `Tailles : ${TAILLES.join(", ")}.`), element("p", reglement), element("p", "Communication : Équipements - votre nom."), element("p", "Signature :"));
  }

  // ---------- Boutons ----------
  for (const v of ["commandes", "lots", "catalogue"]) $("eq-onglet-" + v).addEventListener("click", () => { sousVue = v; lotOuvert = null; $("eq-info").textContent = ""; dessiner(); });
  for (const id of ["eq-recherche", "eq-f-etat", "eq-f-lot"]) $(id).addEventListener("input", dessinerCommandes);
  const clics = {
    "eq-nouvelle": () => ouvrirCommande(), "eq-lot-nouveau": () => ouvrirLot(null), "eq-lot-retour": () => { lotOuvert = null; $("eq-info").textContent = ""; dessiner(); },
    "eq-lot-modifier": () => ouvrirLot(lotOuvert), "eq-recevoir": ouvrirReception, "eq-article-nouveau": () => ouvrirArticle(null),
    "eq-i-distribuer": () => listeDistribuer(commandes.filter((c) => enStock(c) > 0), situation()), "eq-i-payer": listePayer, "eq-i-commander": listeCommander, "eq-i-bon": bonVide,
    "eq-l-fournisseur": listeFournisseur, "eq-l-membres": listeLotMembres, "eq-l-manquants": listeManquants,
    "nc-changer": () => choisirAcheteur(null), "nc-ajouter": () => { ajouterArticle(); calculer(); }, "lc-supprimer": supprimerLigne, "lo-supprimer": supprimerLot,
    "mb-remettre": remettre, "mb-payer": solder, "mb-nouvelle": () => { const m = Membres.liste().find((x) => x.id === client.membre_id); mb.fermer(); ouvrirCommande(m); },
    "rc-tout": () => { for (const i of saisis()) i.value = i.max; compterReception(); },
    "lc-tout-paye": () => { const p = montant(li.c.prix.value), q = entier(li.c.quantite.value, 1, 99); if (p >= 0 && q) li.c.montant_paye.value = versTexte(p * q); dateParDefaut("montant_paye", "date_paiement"); montrerLigne(); },
  };
  for (const [id, f] of Object.entries(clics)) $(id).addEventListener("click", f);
  nc.c.recherche.addEventListener("input", chercher);
  nc.c.recherche.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); $("nc-resultats").querySelector("button")?.click(); } });
  nc.f.addEventListener("input", calculer);
  rc.f.addEventListener("input", compterReception);
  // La date du jour est proposée dès qu'un nombre ou un montant est rempli
  function dateParDefaut(champ, date) { if (Number(String(li.c[champ].value).replace(",", ".")) > 0 && !li.c[date].value) li.c[date].value = aujourdhui(); }
  li.f.addEventListener("input", montrerLigne);
  for (const [k, d] of [["recu", "date_reception"], ["livre", "date_livraison"], ["montant_paye", "date_paiement"]]) li.c[k].addEventListener("change", () => dateParDefaut(k, d));

  return {
    charger,
    // Depuis la fiche d'un membre
    pourMembre: (m) => { sousVue = "commandes"; lotOuvert = null; $("eq-recherche").value = `${m.nom} ${m.prenom}`; $("eq-f-etat").value = $("eq-f-lot").value = ""; },
    vider: () => {
      tour++;
      articles = []; lots = []; commandes = []; lotOuvert = null; sousVue = "commandes"; acheteur = ligne = client = lotModifie = articleOuvert = null;
      for (const o of Object.values(fenetres)) { o.f.reset(); if (o.ouverte()) o.fermer(); }
      for (const id of ["nc-lignes", "nc-resultats", "mb-lignes", "lo-lignes", "rc-lignes", "eq-lots", "eq-lot-articles", "eq-lot-lignes", "eq-articles"]) $(id).replaceChildren();
      for (const id of ["eq-info", "nc-acheteur", "lc-titre", "lc-article", "mb-titre", "mb-resume", "eq-lot-nom", "eq-lot-resume"]) $(id).textContent = "";
      for (const id of ["eq-recherche", "eq-f-etat"]) $(id).value = "";
      dessiner();
    },
  };
})();
