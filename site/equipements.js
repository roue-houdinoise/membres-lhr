"use strict";
// Équipements : commandes des membres, lots envoyés au fournisseur, réceptions, distributions et paiements
const Equipements = (() => {
  const $ = (id) => document.getElementById(id);
  const { simple, euros, versTexte, montant, dateFr, aujourdhui, element, messageErreur, lireTout, demander, quitterSansEnregistrer } = Outils;
  const CHANGE = "Ces données ont été modifiées entre-temps. Fermez cette fenêtre, puis rouvrez-la pour voir la dernière version.";
  const ordre = new Intl.Collator("fr", { sensitivity: "base", numeric: true });
  const TAILLES = ["XS", "S", "M", "L", "XL", "XXL", "3XL"];
  const CLUB = "Stock du club", MANQUE = "Il n'y a plus assez de pièces en stock dans cette taille. Fermez cette fenêtre, puis regardez le stock.";
  let articles = [], lots = [], commandes = [], mouvements = [], lotOuvert = null, sousVue = "commandes", tour = 0;

  // ---------- Calculs sur une ligne ----------
  const nom = (c) => [c.nom, c.prenom].filter(Boolean).join(" ");
  const total = (c) => Number(c.prix) * c.quantite;
  const reste = (c) => Math.round((total(c) - Number(c.montant_paye)) * 100) / 100;
  const lotDe = (c) => lots.find((l) => l.id === c.lot_id);
  const aRemettre = (c) => c.pour_stock ? 0 : c.recu - c.livre;   // reçu, pas encore remis au membre
  const aCommander = (c) => !c.lot_id && !c.du_stock;
  const desMembres = () => commandes.filter((c) => !c.pour_stock);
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
    if (aCommander(c)) return ["À commander au fournisseur", ""];
    if (c.pour_stock && c.recu) return [c.recu === q ? `Reçu le ${dateFr(c.date_reception)}, entré en stock` : `Reçu ${c.recu} sur ${q}, le reste est attendu`, c.recu === q ? "paye" : "apayer"];
    if (c.livre === q) return [`Distribué${c.date_livraison ? ` le ${dateFr(c.date_livraison)}` : ""}`, "paye"];
    if (aRemettre(c) > 0) return [c.du_stock ? `Pris dans le stock, ${aRemettre(c)} à distribuer` : q === 1 ? "Reçu, à distribuer" : `Reçu ${c.recu} sur ${q}, ${aRemettre(c)} à distribuer`, "apayer"];
    if (c.recu) return [`Reçu et distribué ${c.livre} sur ${q}, le reste est attendu`, ""];
    return [l.date_commande ? `Commandé au fournisseur le ${dateFr(l.date_commande)}` : "Lot en préparation", ""];
  }
  function paiement(c) {
    if (c.echange_de) return [`Échange de la taille ${c.taille_rendue}, rien à payer`, "paye"];
    if (reste(c) <= 0) return ["Payé" + (c.date_paiement ? ` le ${dateFr(c.date_paiement)}` : ""), "paye"];
    return Number(c.montant_paye) > 0 ? [`Payé en partie : ${euros(c.montant_paye)}, reste ${euros(reste(c))}`, "apayer"] : [`À payer : ${euros(total(c))}`, "apayer"];
  }

  // ---------- Stock ----------
  // Une ligne par article et par taille ; même calcul que dans la base
  function calculerStock(articles, commandes, mouvements) {
    const m = new Map();
    const ligneDe = (id, taille) => {
      const k = `${id}|${simple(taille)}`;
      if (!m.has(k)) m.set(k, { article: articles.find((a) => a.id === id), taille, dispo: 0, attendu: 0, reserve: 0 });
      return m.get(k);
    };
    for (const x of mouvements) ligneDe(x.article_id, x.taille).dispo += x.nombre;
    for (const c of commandes) {
      if (c.pour_stock) { const l = ligneDe(c.article_id, c.taille); l.dispo += c.recu; l.attendu += attendu(c); }
      if (c.du_stock) { const l = ligneDe(c.article_id, c.taille); l.dispo -= c.quantite; l.reserve += aRemettre(c); }
      if (c.taille_rendue) ligneDe(c.article_id, c.taille_rendue).dispo += c.quantite;
    }
    return [...m.values()].filter((x) => x.article).sort((a, b) => a.article.ordre - b.article.ordre || ordre.compare(a.article.nom, b.article.nom) || rangTaille(a.taille) - rangTaille(b.taille) || ordre.compare(a.taille, b.taille));
  }
  const stock = () => calculerStock(articles, commandes, mouvements);
  const dispo = (id, taille) => stock().find((x) => x.article.id === id && simple(x.taille) === simple(taille))?.dispo ?? 0;
  const echanges = (c) => commandes.filter((x) => x.echange_de === c.id);   // échanges de taille faits à partir de cette ligne
  const articleDe = (c) => articles.find((a) => a.id === c.article_id) ?? articles.find((a) => a.nom === c.article);

  // ---------- Affichage ----------
  const bouton = (texte, action, classe) => { const b = element("button", texte, classe); b.type = "button"; b.addEventListener("click", action); return b; };
  const compteur = (titre, valeur) => { const d = element("div"); d.append(element("dt", titre), element("dd", String(valeur))); return d; };
  const champEtiquete = (c, etiquette) => { c.setAttribute("aria-label", etiquette); return c; };

  async function charger() {
    const ceTour = ++tour;
    if (!articles.length && !$("eq-info").textContent) $("eq-info").textContent = "Chargement des équipements…";
    const [a, l, c, m] = await Promise.all([lireTout("articles"), lireTout("lots"), lireTout("commandes"), lireTout("stock_mouvements")]);
    if (ceTour !== tour) return false;
    const erreur = a.error || l.error || c.error || m.error;
    if (erreur) { $("eq-info").textContent = messageErreur(erreur); return false; }
    if ($("eq-info").textContent.startsWith("Chargement")) $("eq-info").textContent = "";
    articles = a.data.sort((x, y) => x.ordre - y.ordre || ordre.compare(x.nom, y.nom)); lots = l.data; commandes = c.data; mouvements = m.data;
    if (lotOuvert) lotOuvert = lots.find((x) => x.id === lotOuvert.id) ?? null;
    const choisi = $("eq-f-lot").value;
    $("eq-f-lot").replaceChildren(new Option("Tous", ""), new Option("Sans lot", "sans"), new Option(CLUB, "stock"), ...[...lots].sort((x, y) => y.id - x.id).map((x) => new Option(x.nom, x.id)));
    $("eq-f-lot").value = [...$("eq-f-lot").options].some((o) => o.value === choisi) ? choisi : "";
    dessiner();
    return true;
  }

  function dessiner() {
    for (const v of ["commandes", "lots", "stock", "catalogue"]) {
      $("eq-vue-" + v).hidden = v !== sousVue;
      $("eq-onglet-" + v).setAttribute("aria-pressed", String(v === sousVue));
    }
    ({ commandes: dessinerCommandes, lots: dessinerLots, stock: dessinerStock, catalogue: dessinerCatalogue })[sousVue]();
  }

  function ligneBouton(c, avecNom) {
    const [t1, k1] = suivi(c), [t2, k2] = paiement(c), l = lotDe(c), b = bouton("", () => ouvrirLigne(c));
    b.append(element("strong", avecNom ? nom(c) : libelle(c)), avecNom ? element("span", libelle(c)) : "",
      element("span", `${c.echange_de ? "Échangé" : c.pour_stock ? "Commandé" : "Commandé par le membre"} le ${dateFr(c.date_commande)} · ${l ? `lot : ${l.nom}` : c.du_stock ? "stock du club" : "pas encore dans un lot"}`),
      element("span", t1, "etat " + k1), ...echanges(c).map((x) => element("span", `Échangé : ${x.quantite} contre la taille ${x.taille}`)), c.pour_stock ? "" : element("span", t2, "etat " + k2), c.remarque ? element("span", c.remarque) : "");
    return b;
  }

  function filtrees() {
    const mots = simple($("eq-recherche").value).split(" ").filter(Boolean), e = $("eq-f-etat").value, l = $("eq-f-lot").value;
    return desMembres().filter((c) => mots.every((m) => simple(`${nom(c)} ${c.article} ${c.taille}`).includes(m)) &&
      (!l || (l === "sans" ? aCommander(c) : l === "stock" ? c.du_stock : String(c.lot_id) === l)) &&
      (!e || { commander: aCommander(c), attendu: envoye(c) && attendu(c) > 0, distribuer: aRemettre(c) > 0, distribue: c.livre === c.quantite, apayer: reste(c) > 0 && !Number(c.montant_paye), partiel: reste(c) > 0 && Number(c.montant_paye) > 0, paye: reste(c) <= 0 }[e]));
  }

  function dessinerCommandes() {
    $("eq-compteurs").replaceChildren(compteur("À commander", somme(desMembres().filter(aCommander), (c) => c.quantite)),
      compteur("Attendus du fournisseur", somme(desMembres().filter(envoye), attendu)), compteur("Reçus, à distribuer", somme(commandes, aRemettre)),
      compteur("Reste à payer", euros(somme(commandes, reste))));
    const vues = filtrees().sort(parMembre), groupes = new Map();
    for (const c of vues) { const k = c.membre_id ?? nom(c); groupes.set(k, [...(groupes.get(k) ?? []), c]); }
    $("eq-liste").replaceChildren(...[...groupes.values()].map((g) => {
      const li = element("li", "", "groupe-membre"), du = somme(g, reste);
      li.append(bouton(`${nom(g[0])}${du > 0 ? ` – reste ${euros(du)}` : ""}`, () => ouvrirMembre(g[0]), "nom-membre"), ...g.map((c) => ligneBouton(c, false)));
      return li;
    }));
    $("eq-vide").hidden = vues.length > 0;
    $("eq-vide").textContent = desMembres().length ? "Aucune commande ne correspond à ces filtres." : "Aucune commande pour l'instant.";
    $("eq-i-distribuer").disabled = !commandes.some((c) => aRemettre(c) > 0);
    $("eq-demandes").disabled = !commandes.some((c) => c.membre_id && reste(c) > 0);
    $("eq-i-payer").disabled = !commandes.some((c) => reste(c) > 0);
    $("eq-i-commander").disabled = !commandes.some(aCommander);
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
      const n = somme(commandes.filter(aCommander), (c) => c.quantite);
      $("eq-attente").textContent = n ? `${n} article${s(n)} attend${n > 1 ? "ent" : ""} d'être mis dans un lot.` : "Aucun article n'attend d'être commandé au fournisseur.";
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
    $("eq-lot-compteurs").replaceChildren(compteur("Articles", somme(g, (c) => c.quantite)), compteur("Reçus", somme(g, (c) => c.recu)), compteur("Manquants", manque), compteur("À distribuer", somme(g, aRemettre)));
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

  function dessinerStock() {
    const l = stock(), g = commandes.filter((c) => c.pour_stock && attendu(c) > 0).sort(parArticle);
    $("eq-stock-compteurs").replaceChildren(compteur("En stock", somme(l, (x) => x.dispo)), compteur("Commandés pour le stock", somme(l, (x) => x.attendu)));
    const vues = l.filter((x) => x.dispo || x.attendu || x.reserve || $("eq-stock-zero").checked);
    $("eq-stock-liste").replaceChildren(...vues.map((x) => {
      const li = element("li"), b = bouton("", () => ouvrirStock(x));
      b.append(element("strong", `${x.article.nom}, taille ${x.taille}`), element("span", `En stock : ${x.dispo}`, "etat " + (x.dispo ? "paye" : "apayer")),
        x.attendu ? element("span", `Commandé pour le stock, pas encore reçu : ${x.attendu}`) : "", x.reserve ? element("span", `Mis de côté pour des membres : ${x.reserve}`) : "");
      li.append(b);
      return li;
    }));
    $("eq-stock-vide").hidden = vues.length > 0;
    $("eq-stock-attendus-titre").hidden = !g.length;
    $("eq-stock-attendus").replaceChildren(...g.map((c) => { const li = element("li"); li.append(ligneBouton(c, false)); return li; }));
    $("eq-i-stock").disabled = !l.length;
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

  // m : le membre, ou CLUB pour une commande au fournisseur destinée au stock
  function ouvrirCommande(m = null, lot = null) {
    const club = m === CLUB;
    nc.f.reset();
    $("nc-titre").textContent = club ? "Commander pour le stock" : "Nouvelle commande";
    $("nc-bloc-lot").hidden = !club; $("nc-bloc-paiement").hidden = club;
    choixLot(nc.c.lot); nc.c.lot.value = lot?.id ?? "";
    $("nc-lignes").replaceChildren();
    nc.c.date.value = aujourdhui();
    choisirAcheteur(m);
    ajouterArticle(); calculer();
    nc.ouvrir();
  }
  function choisirAcheteur(m) {
    acheteur = m;
    $("nc-acheteur").textContent = m === CLUB ? CLUB : m ? `${m.nom} ${m.prenom}` : "";
    $("nc-choix").hidden = !!m; $("nc-changer").hidden = !m || m === CLUB;
    nc.c.recherche.value = ""; chercher();
  }
  function chercher() {
    const mots = simple(nc.c.recherche.value).split(" ").filter(Boolean);
    const t = mots.length ? Membres.liste().filter((m) => mots.every((x) => simple(m.nom + " " + m.prenom).includes(x))) : [];
    $("nc-resultats").replaceChildren(...t.slice(0, 8).map((m) => bouton(`${m.nom} ${m.prenom}`, () => choisirAcheteur(m))), mots.length && !t.length ? element("p", "Aucun membre à ce nom.", "aide") : "");
  }
  function ajouterArticle() {
    const d = element("div", "", "personne"), a = element("select"), t = element("input"), q = element("input"), o = element("select");
    const presents = new Set(stock().filter((x) => x.dispo > 0).map((x) => x.article.id));
    a.append(new Option("Article à choisir", ""), ...articles.filter((x) => x.actif || presents.has(x.id)).map((x) => new Option(acheteur === CLUB ? x.nom : `${x.nom} : ${euros(x.prix)}`, x.id)));
    o.append(new Option("À choisir : stock ou fournisseur ?", ""), new Option("Prendre dans le stock du club", "stock"), new Option("Commander au fournisseur", "fournisseur"));
    o.name = "origine"; o.hidden = true;
    t.setAttribute("list", "eq-tailles"); t.placeholder = "Taille"; t.maxLength = 20; t.autocomplete = "off";
    q.type = "number"; q.min = 1; q.max = 99; q.value = 1; q.inputMode = "numeric";
    a.name = "article"; t.name = "taille"; q.name = "quantite";
    const deux = element("div", "", "deux-boutons");
    deux.append(champEtiquete(t, "Taille"), champEtiquete(q, "Quantité"));
    d.append(champEtiquete(a, "Article"), deux, element("p", "", "aide"), champEtiquete(o, "Provenance"), bouton("Retirer", () => { d.remove(); calculer(); }, "discret"));
    $("nc-lignes").append(d);
  }
  const lignesSaisies = () => [...$("nc-lignes").children].map((d) => { const [a, o] = d.querySelectorAll("select"), [t, q] = d.querySelectorAll("input"); return { a, o, t, q, info: d.querySelector("p"), article: articles.find((x) => String(x.id) === a.value) }; });
  function calculer() {
    const l = lignesSaisies(), reserve = stock();
    for (const x of l) {
      const tailles = reserve.filter((y) => y.article === x.article && y.dispo > 0), n = tailles.find((y) => simple(y.taille) === simple(x.t.value))?.dispo ?? 0, q = entier(x.q.value, 1, 99);
      x.info.textContent = !x.article ? "" : tailles.length ? `En stock : ${tailles.map((y) => `${y.taille} (${y.dispo})`).join(", ")}.${n && q > n ? " Pas assez pour cette quantité : faites deux lignes pour prendre une partie dans le stock." : ""}` : "Pas en stock.";
      x.o.hidden = acheteur === CLUB || !(n >= q);
      if (x.o.hidden) x.o.value = "";
    }
    $("nc-total").textContent = l.length && acheteur !== CLUB ? `Total : ${euros(somme(l, (x) => Number(x.article?.prix ?? 0) * (entier(x.q.value, 1, 99) || 0)))}` : "";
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
      if (!x.o.hidden && !x.o.value) return o.erreur(x.o, "Cet article est en stock : choisissez entre le stock et le fournisseur.");
    }
    if (acheteur === CLUB) return commanderPourLeStock(o, date, l);
    const paye = o.c.paye.value === "oui";
    if (paye && !o.c.mode.value) return o.erreur(o.c.mode, "Indiquez si le paiement est en liquide ou par banque.");
    const m = acheteur, lignes = l.map((x) => ({
      article_id: x.article.id, du_stock: x.o.value === "stock", recu: x.o.value === "stock" ? Number(x.q.value) : 0,
      membre_id: m.id, nom: m.nom, prenom: m.prenom, article: x.article.nom, prix: x.article.prix, taille: taillePropre(x.t.value), quantite: Number(x.q.value), date_commande: date,
      montant_paye: paye ? Number(x.article.prix) * Number(x.q.value) : 0, mode: paye ? o.c.mode.value : null, date_paiement: paye ? aujourdhui() : null, remarque: o.c.remarque.value.trim() || null,
    }));
    const pris = somme(lignes, (x) => x.recu);
    if (await o.envoyer(() => db.from("commandes").insert(lignes).select("id"), { P0001: MANQUE })) fini(`Commande de ${m.nom} ${m.prenom} enregistrée.${pris ? ` ${pris} article${s(pris)} pris dans le stock, à distribuer.` : ""}`);
  }
  async function commanderPourLeStock(o, date, l) {
    const n = somme(l, (x) => Number(x.q.value));
    const lignes = l.map((x) => ({ article_id: x.article.id, pour_stock: true, nom: CLUB, article: x.article.nom, prix: 0, taille: taillePropre(x.t.value), quantite: Number(x.q.value), date_commande: date, lot_id: o.c.lot.value ? Number(o.c.lot.value) : null, remarque: o.c.remarque.value.trim() || null }));
    if (!(await accordLot(lots.find((x) => String(x.id) === o.c.lot.value)))) return;
    if (await o.envoyer(() => db.from("commandes").insert(lignes).select("id"))) fini(`${n} article${s(n)} noté${s(n)} pour le stock.${o.c.lot.value ? "" : " À mettre dans un lot."}`);
  }
  const choixLot = (champ) => champ.replaceChildren(new Option("Pas encore dans un lot", ""), ...[...lots].sort((a, b) => b.id - a.id).map((l) => new Option(l.nom + (l.date_commande ? ` (commandé le ${dateFr(l.date_commande)})` : " (en préparation)"), l.id)));
  // « xl » et « XL » sont la même taille
  const taillePropre = (t) => [...TAILLES, "Unique"].find((x) => simple(x) === simple(t)) ?? t.trim();

  // ---------- Un article commandé ----------
  let ligne = null;
  const li = fenetre("lc", enregistrerLigne);

  function ouvrirLigne(c) {
    ligne = c;
    li.f.reset();
    $("lc-titre").textContent = nom(c);
    const actuel = articleDe(c), n = c.recu - somme(echanges(c), (x) => x.quantite);
    li.c.article.replaceChildren(...(actuel ? [] : [new Option(c.article, "")]), ...articles.filter((a) => a.actif || a === actuel).map((a) => new Option(a === actuel ? c.article : a.nom, a.id)));
    li.c.article.value = actuel?.id ?? "";
    $("lc-echanger").hidden = c.pour_stock || !actuel || n < 1;
    const l = lotDe(c), echange = c.echange_de || echanges(c).length;
    const raison = echange ? "Cette ligne fait partie d'un échange : l'article, la taille et la quantité ne changent plus." : l?.date_commande ? `Lot commandé au fournisseur le ${dateFr(l.date_commande)} : l'article, la taille, la quantité et le lot sont bloqués.` : c.du_stock && c.livre ? "Article déjà distribué : l'article, la taille et la quantité sont bloqués." : "";
    $("lc-raison").textContent = raison ? raison + ($("lc-echanger").hidden ? "" : " Si la taille ne convient pas au membre, utilisez « Échanger la taille ».") : "";
    $("lc-corriger").hidden = !raison || !!echange;
    bloquer(!!raison);
    choixLot(li.c.lot);
    li.c.origine.value = c.du_stock ? "stock" : "fournisseur";
    // Un article déjà reçu du fournisseur ne vient plus du stock
    $("lc-bloc-origine").hidden = c.pour_stock || (!c.du_stock && c.recu > 0);
    $("lc-bloc-distribution").hidden = c.pour_stock;
    for (const id of ["lc-bloc-prix", "lc-bloc-paiement"]) $(id).hidden = c.pour_stock || !!c.echange_de;
    $("lc-date-titre").textContent = c.echange_de ? "Échangé le" : c.pour_stock ? "Date de la demande" : "Commandé par le membre le";
    for (const k of ["taille", "quantite", "date_commande", "recu", "date_reception", "livre", "date_livraison", "mode", "date_paiement", "remarque"]) li.c[k].value = c[k] ?? "";
    li.c.prix.value = versTexte(c.prix); li.c.montant_paye.value = versTexte(c.montant_paye); li.c.lot.value = c.lot_id ?? "";
    montrerLigne();
    li.ouvrir();
  }
  function bloquer(oui) { for (const k of ["article", "taille", "quantite", "lot", "origine"]) li.c[k].disabled = oui; }
  async function debloquer() {
    const l = lotDe(ligne);
    if (!(await demander("Corriger quand même ?", l ? `Ce lot a été commandé le ${dateFr(l.date_commande)}. Prévenez aussi le fournisseur, sinon il livrera l'ancienne commande.` : "Cet article est déjà distribué. Ne corrigez que s'il y a eu une erreur de saisie : pour une taille qui ne convient pas, utilisez « Échanger la taille ».", "Corriger", "Laisser", true)) || !li.ouverte()) return;
    const propre = li.photo() === li.depart;
    bloquer(false);
    if (propre) li.depart = li.photo();
    $("lc-corriger").hidden = true; $("lc-raison").textContent = "";
    li.c.taille.focus();
  }
  // Un lot déjà envoyé ne change pas sans que le fournisseur soit prévenu
  const accordLot = (l) => !l?.date_commande ? true : demander("Lot déjà commandé", `« ${l.nom} » a été commandé le ${dateFr(l.date_commande)}. Si vous y ajoutez des articles maintenant, prévenez aussi le fournisseur.`, "Ajouter", "Annuler");
  const articleChoisi = () => articles.find((a) => String(a.id) === li.c.article.value);
  function montrerLigne() {
    const du = li.c.origine.value === "stock", a = articleChoisi();
    $("lc-bloc-fournisseur").hidden = du;
    $("lc-stock").textContent = a && !ligne.pour_stock && !li.c.taille.disabled ? `En stock dans cette taille : ${dispoPour(ligne, a)}${ligne.du_stock && a === articleDe(ligne) ? " (y compris cette commande)" : ""}.` : "";
    if (ligne.pour_stock || ligne.echange_de) { $("lc-total").textContent = ""; return; }
    const prix = montant(li.c.prix.value), q = entier(li.c.quantite.value, 1, 99), p = montant(li.c.montant_paye.value);
    $("lc-total").textContent = Number.isNaN(q) || !(prix >= 0) || prix === null ? "" : `Total : ${euros(prix * q)}` + (p >= 0 ? ` · reste à payer : ${euros(Math.max(0, prix * q - (p ?? 0)))}` : "");
  }
  // Pièces disponibles pour cette ligne, en comptant celles qu'elle a déjà prises
  const dispoPour = (c, a) => dispo(a.id, li.c.taille.value) + (c.du_stock && a === articleDe(c) && simple(c.taille) === simple(li.c.taille.value) ? c.quantite : 0);
  async function enregistrerLigne(o) {
    const c = o.c, club = ligne.pour_stock, du = !club && c.origine.value === "stock", a = articleChoisi(), offert = club || !!ligne.echange_de;
    const prix = offert ? 0 : montant(c.prix.value), paye = offert ? 0 : montant(c.montant_paye.value) ?? 0, q = entier(c.quantite.value, 1, 99);
    const recu = du ? q : entier(c.recu.value || "0", 0, 99), livre = club ? 0 : entier(c.livre.value || "0", 0, 99), date = dateOk(o, c.date_commande, "de la commande");
    if (!date) return;
    if (!c.taille.value.trim()) return o.erreur(c.taille, "Indiquez la taille.");
    if (Number.isNaN(q)) return o.erreur(c.quantite, "La quantité n'est pas valide.");
    if (prix === null || Number.isNaN(prix)) return o.erreur(c.prix, "Le prix n'est pas valide. Exemple : 55 ou 55,50.");
    if (Number.isNaN(recu) || recu > q) return o.erreur(c.recu, `Le nombre reçu doit être entre 0 et ${q}.`);
    if (du && !(a && dispoPour(ligne, a) >= q)) return o.erreur(c.quantite, "Il n'y a pas assez de pièces en stock dans cette taille.");
    if (recu && !du && !lots.find((l) => String(l.id) === c.lot.value)?.date_commande) return o.erreur(c.lot, "Un article reçu doit appartenir à un lot commandé au fournisseur.");
    if (Number.isNaN(livre) || livre > recu) return o.erreur(c.livre, "On ne peut pas distribuer plus que ce qui est reçu.");
    const rendus = somme(echanges(ligne), (x) => x.quantite);
    if (livre < rendus) return o.erreur(c.livre, `${rendus} pièce${s(rendus)} déjà échangée${s(rendus)} : le nombre distribué ne peut pas descendre plus bas.`);
    if (Number.isNaN(paye)) return o.erreur(c.montant_paye, "Le montant payé n'est pas valide. Exemple : 20 ou 20,50.");
    if (paye > prix * q) return o.erreur(c.montant_paye, `Le montant payé dépasse le total (${euros(prix * q)}).`);
    if (paye && !c.mode.value) return o.erreur(c.mode, "Indiquez si le paiement est en liquide ou par banque.");
    for (const [k, oui, quoi] of [["date_reception", !du && recu, "de réception"], ["date_livraison", livre, "de distribution"], ["date_paiement", paye, "de paiement"]])
      if (oui && !dateOk(o, c[k], quoi)) return;
    const x = ligne, v = {
      article_id: a?.id ?? null, article: a && a !== articleDe(ligne) ? a.nom : ligne.article, du_stock: du,
      taille: taillePropre(c.taille.value), quantite: q, prix, date_commande: date, lot_id: c.lot.value && !du ? Number(c.lot.value) : null, recu, date_reception: recu && !du ? c.date_reception.value : null,
      livre, date_livraison: livre ? c.date_livraison.value : null, montant_paye: paye, mode: paye ? c.mode.value : null, date_paiement: paye ? c.date_paiement.value : null, remarque: c.remarque.value.trim() || null,
    };
    if (v.lot_id && v.lot_id !== x.lot_id && !(await accordLot(lots.find((l) => l.id === v.lot_id)))) return;
    if (await o.envoyer(() => db.from("commandes").update(v).eq("id", x.id).eq("modifie_le", x.modifie_le).select("id"), { P0001: MANQUE })) fini(`${nom(x)} : enregistré.`);
  }
  async function supprimerLigne() {
    const c = ligne, deja = Number(c.montant_paye) > 0, l = lotDe(c);
    if (echanges(c).length) return li.erreur(null, "Cet article a été échangé. Supprimez d'abord la ligne de l'échange.");
    if (!(await demander("Supprimer cet article ?", `${libelle(c)}, commandé ${c.pour_stock ? "pour le stock" : `par ${nom(c)}`}, sera effacé définitivement${deja ? `, avec le paiement de ${euros(c.montant_paye)}. Pensez à rembourser le membre si nécessaire` : ""}.${c.echange_de ? ` L'échange est annulé : la taille ${c.taille_rendue} ressort du stock.` : ""}${l?.date_commande && !c.recu ? " Le lot est déjà commandé : prévenez aussi le fournisseur." : ""}${c.du_stock ? " Les pièces reviennent dans le stock." : c.pour_stock && c.recu ? " Les pièces reçues sortent du stock." : c.recu ? " Si le club garde les pièces déjà reçues, ajoutez-les ensuite au stock." : ""}`, "Supprimer", "Garder", true))) return;
    if (await li.envoyer(() => db.from("commandes").delete().eq("id", c.id), { P0001: "Des pièces de cette commande ont déjà été données à des membres : elle ne peut plus être supprimée." })) fini("Article supprimé.");
  }

  // ---------- Échange de taille ----------
  // La commande d'origine ne change pas : l'échange est une ligne à part, gratuite, et la pièce rendue rentre en stock
  let echange = null;
  const ec = fenetre("ec", enregistrerEchange);
  async function ouvrirEchange() {
    const c = ligne;
    await li.quitter();
    if (li.ouverte()) return;
    echange = c;
    const n = c.recu - somme(echanges(c), (x) => x.quantite);
    ec.f.reset();
    $("ec-texte").textContent = `${nom(c)} rend : ${articleDe(c).nom}, taille ${c.taille}. La pièce rendue rentre dans le stock du club. La commande et le paiement ne changent pas.`;
    ec.c.nombre.max = n; ec.c.nombre.value = 1;
    $("ec-bloc-nombre").hidden = n === 1;
    ec.c.date.value = aujourdhui();
    montrerEchange();
    ec.ouvrir();
  }
  function montrerEchange() {
    const a = articleDe(echange), t = ec.c.taille.value, l = stock().filter((x) => x.article === a && x.dispo > 0 && simple(x.taille) !== simple(echange.taille));
    const assez = t.trim() && dispo(a.id, t) >= entier(ec.c.nombre.value, 1, 99) && simple(t) !== simple(echange.taille);
    $("ec-stock").textContent = l.length ? `Autres tailles en stock : ${l.map((x) => `${x.taille} (${x.dispo})`).join(", ")}.` : "Aucune autre taille en stock.";
    $("ec-bloc-origine").hidden = !assez;
    $("ec-attente").textContent = t.trim() && !assez && simple(t) !== simple(echange.taille) ? "Pas assez de pièces en stock dans cette taille : elle sera à commander au fournisseur, puis à distribuer quand elle arrive." : "";
    return assez;
  }
  async function enregistrerEchange(o) {
    const c = echange, t = taillePropre(o.c.taille.value), n = entier(o.c.nombre.value, 1, Number(o.c.nombre.max));
    if (Number.isNaN(n)) return o.erreur(o.c.nombre, `Indiquez un nombre entre 1 et ${o.c.nombre.max}.`);
    if (!t) return o.erreur(o.c.taille, "Indiquez la nouvelle taille.");
    if (simple(t) === simple(c.taille)) return o.erreur(o.c.taille, "C'est la taille que le membre rend. Indiquez une autre taille.");
    const date = dateOk(o, o.c.date, "de l'échange"), choix = montrerEchange() ? o.c.suite.value : "commander";
    if (!date) return;
    const r = await o.envoyer(() => db.rpc("echanger_article", { p_id: c.id, p_nombre: n, p_taille: t, p_date: date, p_du_stock: choix !== "commander", p_remis: choix === "remis" }), { P0001: "L'échange n'est plus possible : le stock ou la commande a changé. Fermez cette fenêtre, puis recommencez." });
    if (r) fini(`${nom(c)} : taille ${c.taille} échangée contre ${t}. ${choix === "remis" ? "La nouvelle pièce est distribuée." : choix === "stock" ? "La nouvelle pièce est à distribuer." : "La nouvelle taille est à commander au fournisseur."}`);
  }

  // ---------- Tous les articles d'un membre ----------
  let client = null;
  const mb = fenetre("mb", () => {});
  const duMembre = (c) => desMembres().filter((x) => c.membre_id ? x.membre_id === c.membre_id : !x.membre_id && nom(x) === nom(c)).sort(parMembre);

  function ouvrirMembre(c) {
    client = c;
    mb.f.reset();
    $("mb-titre").textContent = nom(c);
    const l = duMembre(c);
    $("mb-resume").textContent = `${somme(l, aRemettre)} à distribuer · reste à payer : ${euros(somme(l, reste))}`;
    $("mb-lignes").replaceChildren(...l.map((x) => {
      const i = element("li"), lab = element("label"), k = element("input"), t = element("span");
      k.type = "checkbox"; k.value = x.id; k.name = "id";
      t.append(element("strong", libelle(x)), element("span", suivi(x)[0]), element("span", paiement(x)[0]));
      lab.append(k, t); i.append(lab);
      return i;
    }));
    mb.c.date.value = aujourdhui();
    $("mb-demande").hidden = !c.membre_id || !(somme(l, reste) > 0);
    $("mb-nouvelle").hidden = !c.membre_id || !Membres.liste().some((m) => m.id === c.membre_id);
    mb.ouvrir();
  }
  const coches = () => duMembre(client).filter((x) => $("mb-lignes").querySelector(`input[value="${x.id}"]`)?.checked);
  async function remettre() {
    const l = coches().filter((x) => aRemettre(x) > 0), c = client;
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
    const libres = commandes.filter(aCommander).sort(parMembre);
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
    if (ids.length && !(await accordLot(l))) return;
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
    if (!(await demander(`Supprimer « ${l.nom} » ?`, "Les commandes sont conservées : elles redeviennent « à commander au fournisseur ».", "Supprimer le lot", "Garder", true))) return;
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
      {
      const club = somme(l.filter((x) => commandes.find((c) => c.id === x.id)?.pour_stock), (x) => x.nombre), m = n - club;
      fini([`${n} article${s(n)} reçu${s(n)}.`, m ? `${m} à distribuer aux membres.` : "", club ? `${club} entré${s(club)} en stock.` : ""].filter(Boolean).join(" "));
    }
  }

  // ---------- Compter ou corriger le stock ----------
  const st = fenetre("st", enregistrerStock);
  function ouvrirStock(x = null) {
    st.f.reset();
    $("st-titre").textContent = x ? `${x.article.nom}, taille ${x.taille}` : "Ajouter ou compter un article";
    $("st-choix").hidden = !!x;
    st.c.article.replaceChildren(new Option("Article à choisir", ""), ...articles.map((a) => new Option(a.nom, a.id)));
    st.c.article.value = x?.article.id ?? ""; st.c.taille.value = x?.taille ?? "";
    st.c.date.value = aujourdhui();
    montrerStock();
    st.ouvrir();
  }
  function montrerStock() {
    const id = Number(st.c.article.value), t = st.c.taille.value.trim(), x = stock().find((y) => y.article.id === id && simple(y.taille) === simple(t));
    $("st-actuel").textContent = id && t ? `Actuellement en stock : ${x?.dispo ?? 0}` : "";
    $("st-reserve").textContent = x?.reserve ? `Ne comptez pas ${x.reserve > 1 ? `les ${x.reserve} pièces déjà mises` : "la pièce déjà mise"} de côté pour des membres.` : "";
    const meme = (y) => y.article_id === id && simple(y.taille) === simple(t), h = !id || !t ? [] : [
      ...mouvements.filter(meme).map((m) => [m.date_mouvement, m.nombre, m.motif]),
      ...commandes.filter((c) => c.pour_stock && c.recu && meme(c)).map((c) => [c.date_reception, c.recu, `Reçu, ${lotDe(c)?.nom ?? "lot"}`]),
      ...commandes.filter((c) => c.du_stock && meme(c)).map((c) => [c.date_commande, -c.quantite, `${c.echange_de ? "Échange," : "Pour"} ${nom(c)}`]),
      ...commandes.filter((c) => c.taille_rendue && c.article_id === id && simple(c.taille_rendue) === simple(t)).map((c) => [c.date_commande, c.quantite, `Échange, rendu par ${nom(c)}`])].sort((a, b) => b[0].localeCompare(a[0]));
    $("st-historique-titre").hidden = !h.length;
    $("st-historique").replaceChildren(...h.map(([d, n, m]) => element("li", `${dateFr(d)} : ${n > 0 ? "+" : "−"}${Math.abs(n)} · ${m}`)));
  }
  async function enregistrerStock(o) {
    const c = o.c, a = articles.find((x) => String(x.id) === c.article.value), n = entier(c.nombre.value, 0, 999);
    if (!a) return o.erreur(c.article, "Choisissez l'article.");
    if (!c.taille.value.trim()) return o.erreur(c.taille, "Indiquez la taille. Écrivez « Unique » s'il n'y en a pas.");
    if (Number.isNaN(n)) return o.erreur(c.nombre, "Indiquez le nombre de pièces en stock (0 s'il n'y en a plus).");
    if (!c.motif.value) return o.erreur(c.motif, "Choisissez la raison.");
    const date = dateOk(o, c.date, "du comptage"), t = taillePropre(c.taille.value), note = c.remarque.value.trim();
    if (!date) return;
    const r = await o.envoyer(() => db.rpc("compter_stock", { p_article: a.id, p_taille: t, p_compte: n, p_date: date, p_motif: c.motif.value + (note ? ` : ${note}` : "") }));
    if (r) fini(`${a.nom}, taille ${t} : ${n} en stock${r.data ? "" : ", rien à corriger"}.`);
  }
  function listeStock() {
    const l = stock().filter((x) => x.dispo || x.attendu);
    imprimerListe("Stock d'équipements", situation(), Listes.tableau([["Article", 46], ["Taille", 12, C], ["En stock", 13, C], ["Commandé", 14, C], ["Compté", 15]],
      [...l.map((x) => ({ cellules: [x.article.nom, x.taille, x.dispo, x.attendu || "", ""] })), gras("Total", "", somme(l, (x) => x.dispo), somme(l, (x) => x.attendu), "")]));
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

  const resteTexte = (c) => c.echange_de ? "échange" : reste(c) > 0 ? euros(reste(c)) : "payé";
  function listeDistribuer(liste, sousTitre) {
    imprimerListe("Reçu, à distribuer aux membres", sousTitre, Listes.tableau([["Membre", 22], ["Téléphone", 13], ["Article", 25], ["Taille", 8, C], ["Nb", 6, C], ["Reste à payer", 13, D], ["Signature", 13]],
      [...rangees(liste, (c, p) => [p ? nom(c) : "", p ? telephone(c) : "", c.article, c.taille, aRemettre(c), resteTexte(c), ""]), gras("Total", "", "", "", somme(liste, aRemettre), euros(somme(liste, reste)), "")]));
  }
  function listePayer() {
    const l = commandes.filter((c) => reste(c) > 0);
    imprimerListe("Équipements à payer", situation(), Listes.tableau([["Membre", 21], ["Téléphone", 13], ["Article", 24], ["Reçu", 8, C], ["Total", 11, D], ["Payé", 11, D], ["Reste", 12, D]],
      [...rangees(l, (c, p) => [p ? nom(c) : "", p ? telephone(c) : "", `${libelle(c)}`, `${c.recu}/${c.quantite}`, euros(total(c)), euros(c.montant_paye), euros(reste(c))]),
        gras("Total", "", "", "", euros(somme(l, total)), euros(somme(l, (c) => Number(c.montant_paye))), euros(somme(l, reste)))]));
  }
  function listeCommander() {
    const l = commandes.filter(aCommander);
    imprimerListe("Commandes à envoyer au fournisseur", situation(), recapitulatif(l), element("h2", "Par membre"),
      Listes.tableau([["Membre", 30], ["Date", 14], ["Article", 38], ["Taille", 10, C], ["Nb", 8, C]], rangees(l, (c, p) => [p ? nom(c) : "", dateFr(c.date_commande), c.article, c.taille, c.quantite])));
  }
  const recapitulatif = (l) => Listes.tableau([["Article", 60], ["Taille", 20, C], ["Quantité", 20, C]], [...recapituler(l).map((x) => ({ cellules: [x.article, x.taille, x.quantite] })), gras("Total", "", somme(l, (c) => c.quantite))]);
  const dateLot = (l) => `${l.nom} – ${l.date_commande ? `commandé le ${dateFr(l.date_commande)}` : "en préparation"}`;
  function listeFournisseur() { imprimerListe("Commande au fournisseur", dateLot(lotOuvert), recapitulatif(duLot(lotOuvert))); }
  function listeLotMembres() {
    const l = duLot(lotOuvert);
    imprimerListe("Contenu du lot par membre", `${dateLot(lotOuvert)} · ${situation()}`, Listes.tableau([["Membre", 22], ["Date", 12], ["Article", 25], ["Taille", 8, C], ["Nb", 6, C], ["Reçu", 7, C], ["Remis", 8, C], ["Reste à payer", 12, D]],
      [...rangees(l, (c, p) => [p ? nom(c) : "", dateFr(c.date_commande), c.article, c.taille, c.quantite, c.recu, c.pour_stock ? "" : c.livre, c.pour_stock ? "" : resteTexte(c)]),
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

  const demanderPaiements = (seul) => Demandes.ouvrir({ titre: "Équipements à payer", filtre: {}, seul, apres: charger });

  // ---------- Boutons ----------
  for (const v of ["commandes", "lots", "stock", "catalogue"]) $("eq-onglet-" + v).addEventListener("click", () => { sousVue = v; lotOuvert = null; $("eq-info").textContent = ""; dessiner(); });
  for (const id of ["eq-recherche", "eq-f-etat", "eq-f-lot"]) $(id).addEventListener("input", dessinerCommandes);
  const clics = {
    "eq-nouvelle": () => ouvrirCommande(), "eq-lot-nouveau": () => ouvrirLot(null), "eq-lot-retour": () => { lotOuvert = null; $("eq-info").textContent = ""; dessiner(); },
    "eq-lot-modifier": () => ouvrirLot(lotOuvert), "eq-recevoir": ouvrirReception, "eq-article-nouveau": () => ouvrirArticle(null),
    "eq-i-distribuer": () => listeDistribuer(commandes.filter((c) => aRemettre(c) > 0), situation()), "eq-i-payer": listePayer, "eq-i-commander": listeCommander, "eq-i-bon": bonVide, "eq-i-stock": listeStock,
    "eq-stock-ajouter": () => ouvrirStock(), "eq-stock-commander": () => ouvrirCommande(CLUB), "eq-lot-stock": () => ouvrirCommande(CLUB, lotOuvert),
    "eq-l-fournisseur": listeFournisseur, "eq-l-membres": listeLotMembres, "eq-l-manquants": listeManquants,
    "nc-changer": () => choisirAcheteur(null), "nc-ajouter": () => { ajouterArticle(); calculer(); }, "lc-supprimer": supprimerLigne, "lc-corriger": debloquer, "lc-echanger": ouvrirEchange, "lo-supprimer": supprimerLot,
    "eq-demandes": () => demanderPaiements(),
    "mb-demande": async () => { const id = client.membre_id; await mb.quitter(); if (!mb.ouverte()) demanderPaiements((d) => d.membre_id === id); },
    "mb-remettre": remettre, "mb-payer": solder, "mb-nouvelle": () => { const m = Membres.liste().find((x) => x.id === client.membre_id); mb.fermer(); ouvrirCommande(m); },
    "rc-tout": () => { for (const i of saisis()) i.value = i.max; compterReception(); },
    "lc-tout-paye": () => { const p = montant(li.c.prix.value), q = entier(li.c.quantite.value, 1, 99); if (p >= 0 && q) li.c.montant_paye.value = versTexte(p * q); dateParDefaut("montant_paye", "date_paiement"); montrerLigne(); },
  };
  for (const [id, f] of Object.entries(clics)) $(id).addEventListener("click", f);
  nc.c.recherche.addEventListener("input", chercher);
  nc.c.recherche.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); $("nc-resultats").querySelector("button")?.click(); } });
  $("eq-stock-zero").addEventListener("change", dessinerStock);
  st.f.addEventListener("input", montrerStock);
  nc.f.addEventListener("input", calculer);
  rc.f.addEventListener("input", compterReception);
  // La date du jour est proposée dès qu'un nombre ou un montant est rempli
  function dateParDefaut(champ, date) { if (Number(String(li.c[champ].value).replace(",", ".")) > 0 && !li.c[date].value) li.c[date].value = aujourdhui(); }
  li.f.addEventListener("input", montrerLigne);
  // Un autre article : son prix du catalogue est proposé
  li.c.article.addEventListener("change", () => { const a = articleChoisi(); if (a) li.c.prix.value = versTexte(a === articleDe(ligne) ? ligne.prix : a.prix); montrerLigne(); });
  ec.f.addEventListener("input", montrerEchange);
  for (const [k, d] of [["recu", "date_reception"], ["livre", "date_livraison"], ["montant_paye", "date_paiement"]]) li.c[k].addEventListener("change", () => dateParDefaut(k, d));

  return {
    charger, calculerStock,
    // Depuis la fiche d'un membre
    pourMembre: (m) => { sousVue = "commandes"; lotOuvert = null; $("eq-recherche").value = `${m.nom} ${m.prenom}`; $("eq-f-etat").value = $("eq-f-lot").value = ""; },
    vider: () => {
      tour++;
      articles = []; lots = []; commandes = []; mouvements = []; lotOuvert = null; sousVue = "commandes"; acheteur = ligne = echange = client = lotModifie = articleOuvert = null;
      for (const o of Object.values(fenetres)) { o.f.reset(); if (o.ouverte()) o.fermer(); }
      for (const id of ["nc-lignes", "nc-resultats", "mb-lignes", "lo-lignes", "rc-lignes", "st-historique", "eq-stock-liste", "eq-stock-attendus", "eq-lots", "eq-lot-articles", "eq-lot-lignes", "eq-articles"]) $(id).replaceChildren();
      for (const id of ["eq-info", "st-titre", "st-actuel", "st-reserve", "nc-acheteur", "lc-titre", "lc-raison", "ec-texte", "mb-titre", "mb-resume", "eq-lot-nom", "eq-lot-resume"]) $(id).textContent = "";
      for (const id of ["eq-recherche", "eq-f-etat"]) $(id).value = "";
      dessiner();
    },
  };
})();
