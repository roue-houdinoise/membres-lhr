"use strict";
// Événements du club (soupers, voyages en car) et inscriptions
const Evenements = (() => {
  const $ = (id) => document.getElementById(id);
  const { simple, euros, arrondi, joindreAcomptes, versTexte, montant, dateFr, aujourdhui, element, messageErreur, lireTout, demander, quitterSansEnregistrer } = Outils;
  const TYPES = { souper: "Souper", car: "Voyage en car" };
  const MODES = { liquide: "liquide", banque: "banque" };
  const TARIFS = {
    souper: [{ nom: "Par personne", prix: null }],
    car: [{ nom: "Membre ou conjoint", prix: 0 }, { nom: "Enfant de moins de 12 ans", prix: 0 }, { nom: "Autre personne", prix: 25 }],
  };
  const CHANGE = "a été modifié entre-temps. Fermez cette fenêtre, puis rouvrez-la pour voir la dernière version.";
  const COMPLET = "Toutes les places sont prises. Désinscrivez d'abord quelqu'un ou augmentez le nombre de places de l'événement.";
  let evenements = [], inscriptions = [], courant = null, tour = 0;

  const dateLongue = (d) => new Intl.DateTimeFormat("fr-BE", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(d));
  const heure = (h) => h ? h.slice(0, 5).replace(":", "h") : "";
  const de = (ev) => inscriptions.filter((i) => i.evenement_id === ev.id);
  const nomComplet = (i) => [i.nom, i.prenom].filter(Boolean).join(" ");
  // Personnes inscrites ensemble ; la principale est le premier membre, sinon la première inscrite
  const ensemble = (i) => de(courant).filter((x) => x.reservation === i.reservation).sort((a, b) => a.id - b.id);
  const principale = (i) => { const g = ensemble(i); return g.find((x) => x.membre_id) ?? g[0]; };
  const somme = (liste) => liste.reduce((s, i) => s + Number(i.montant ?? 0), 0);
  const bouton = (texte, action, classe) => {
    const b = element("button", texte, classe);
    b.type = "button";
    b.addEventListener("click", action);
    return b;
  };
  function choix(options, valeur, etiquette) {
    const s = element("select");
    s.append(...options.map(([v, t]) => new Option(t, v)));
    if (!options.some(([v]) => v === valeur) && valeur) s.append(new Option(valeur, valeur));
    s.value = valeur ?? "";
    s.setAttribute("aria-label", etiquette);
    return s;
  }
  const optionsTarif = (ev) => ev.tarifs.map((t) => [t.nom, `${t.nom} : ${t.prix === null ? "prix à fixer" : t.prix === 0 ? "gratuit" : euros(t.prix)}`]);
  const optionsMenu = (ev) => [["", "Menu à choisir"], ...ev.menus.map((m) => [m, m])];
  const optionsGroupe = [["", "Sans groupe"], ...[1, 2, 3, 4, 5].map((n) => [String(n), `Groupe ${n}`])];

  // ---------- Chargement et affichage ----------
  async function charger() {
    const ceTour = ++tour;
    if (!evenements.length) $("ev-info").textContent = $("ev-info").textContent || "Chargement des événements…";
    const [e, i, a] = await Promise.all([lireTout("evenements"), lireTout("inscriptions"), lireTout("acomptes")]);
    if (ceTour !== tour) return false;
    const erreur = e.error || i.error || a.error;
    if (erreur) { $("ev-info").textContent = messageErreur(erreur); return false; }
    if ($("ev-info").textContent.startsWith("Chargement")) $("ev-info").textContent = "";
    evenements = e.data; inscriptions = joindreAcomptes(i.data, a.data);
    if (courant) courant = evenements.find((x) => x.id === courant.id) ?? null;
    dessiner();
    return true;
  }

  function dessiner() {
    $("ev-tous").hidden = !!courant;
    $("ev-detail").hidden = !courant;
    if (courant) return dessinerDetail();
    const jour = aujourdhui();
    const carte = (ev) => {
      const li = element("li"), b = bouton("", () => { courant = ev; $("ev-info").textContent = ""; $("ev-recherche").value = $("ev-filtre").value = ""; dessiner(); window.scrollTo(0, 0); });
      const n = de(ev).filter((i) => !i.attente).length;
      b.append(element("strong", ev.nom), element("span", `${TYPES[ev.type]} · ${dateLongue(ev.date)}`),
        element("span", ev.places ? `${n} inscrit${n > 1 ? "s" : ""} sur ${ev.places} places` : `${n} inscrit${n > 1 ? "s" : ""}`));
      li.append(b);
      return li;
    };
    const futurs = evenements.filter((e) => e.date >= jour).sort((a, b) => a.date.localeCompare(b.date));
    const passes = evenements.filter((e) => e.date < jour).sort((a, b) => b.date.localeCompare(a.date));
    $("ev-futurs").replaceChildren(...futurs.map(carte));
    $("ev-passes").replaceChildren(...passes.map(carte));
    $("ev-vide").hidden = futurs.length > 0;
    $("ev-passes-titre").hidden = !passes.length;
  }

  function compteur(titre, valeur) {
    const d = element("div");
    d.append(element("dt", titre), element("dd", String(valeur)));
    return d;
  }

  function etat(i) {
    if (i.attente) return ["Liste d'attente", ""];
    if (i.montant === 0) return ["Gratuit", "paye"];
    if (i.paye) return [`Payé${i.mode ? ` (${MODES[i.mode]})` : ""}${i.date_paiement ? ` le ${dateFr(i.date_paiement)}` : ""}`, "paye"];
    if (i.verse) return [`Acompte reçu : ${euros(i.verse)}${i.reste === null ? "" : `, reste ${euros(i.reste)}`}`, "apayer"];
    return ["À payer", "apayer"];
  }

  function dessinerDetail() {
    const ev = courant, toutes = de(ev), inscrits = toutes.filter((i) => !i.attente);
    const attente = toutes.filter((i) => i.attente).sort((a, b) => a.id - b.id);
    $("ev-nom").textContent = ev.nom;
    $("ev-resume").textContent = [`${TYPES[ev.type]} · ${dateLongue(ev.date)}${ev.heure ? ` à ${heure(ev.heure)}` : ""}`, ev.lieu,
      ev.date_limite && `Inscriptions jusqu'au ${dateFr(ev.date_limite)}${ev.date_limite < aujourdhui() ? " (date dépassée)" : ""}`, ev.infos].filter(Boolean).join("\n");
    const libres = ev.places ? ev.places - inscrits.length : null;
    $("ev-compteurs").replaceChildren(compteur(ev.type === "souper" ? "Repas" : "Inscrits", inscrits.length), compteur("Places libres", libres ?? "–"), compteur("En attente", attente.length));
    // Le dernier paiement d'une personne est ce qui restait après ses acomptes
    const recus = inscrits.flatMap((i) => [...i.acomptes, ...(i.paye ? [{ mode: i.mode, montant: Math.max(0, Number(i.montant ?? 0) - i.verse) }] : [])]);
    const par = (mode) => euros(somme(recus.filter((r) => r.mode === mode)));
    const sansMode = somme(recus.filter((r) => !r.mode));
    $("ev-argent").replaceChildren(compteur("Attendu", euros(somme(inscrits))), compteur("Reste à payer", euros(inscrits.reduce((s, i) => s + (i.reste ?? 0), 0))),
      compteur("Reçu en liquide", par("liquide")), compteur("Reçu par banque", par("banque")), sansMode ? compteur("Reçu, mode non précisé", euros(sansMode)) : "");
    const compter = (cle, vide) => [...inscrits.reduce((m, i) => m.set(i[cle] || vide, (m.get(i[cle] || vide) ?? 0) + 1), new Map())]
      .sort((a, b) => a[0].localeCompare(b[0], "fr")).map(([k, n]) => `${k} : ${n}`).join(" · ");
    const sansPrix = inscrits.filter((i) => i.montant === null).length;
    $("ev-details").textContent = !inscrits.length ? "" : [ev.menus.length && `Menus – ${compter("menu", "à choisir")}`, `Tarifs – ${compter("tarif", "non précisé")}`,
      sansPrix && `Prix pas encore fixé pour ${sansPrix} personne${sansPrix > 1 ? "s" : ""} : le total attendu est incomplet.`].filter(Boolean).join("\n");
    $("ev-place-libre").textContent = libres > 0 && attente.length
      ? `Une place est libre. Première personne en attente : ${nomComplet(attente[0])}. Ouvrez sa ligne pour l'inscrire.` : "";
    const impayes = Listes.impayes(toutes).length;
    $("li-reservations").disabled = !inscrits.length;
    $("ev-demandes").disabled = !impayes;
    $("li-attente").hidden = !attente.length;
    $("li-attente").textContent = `Liste d'attente (${attente.length})`;
    $("li-apayer").disabled = !impayes;
    $("li-apayer").textContent = `Liste à payer (${impayes})`;
    $("li-depart").hidden = ev.type !== "car";
    $("li-depart").disabled = !inscrits.length;
    const q = simple($("ev-recherche").value), f = $("ev-filtre").value;
    const tete = new Map(toutes.map((i) => [i.id, principale(i)]));
    const vus = toutes.filter((i) => (simple(nomComplet(i)).includes(q) || simple(nomComplet(tete.get(i.id))).includes(q)) &&
      (!f || (f === "attente" ? i.attente : !i.attente && (f === "paye" ? i.paye : !i.paye && i.reste !== 0))));
    const ordre = new Intl.Collator("fr", { sensitivity: "base" });
    // Les accompagnants suivent la personne avec qui ils viennent
    vus.sort((a, b) => {
      if (a.attente || b.attente) return a.attente - b.attente || a.id - b.id;
      const x = tete.get(a.id), y = tete.get(b.id);
      return ordre.compare(x.nom, y.nom) || ordre.compare(x.prenom ?? "", y.prenom ?? "") || x.id - y.id || (b === y) - (a === x) || a.id - b.id;
    });
    $("ev-liste").replaceChildren(...vus.map((i) => {
      const li = element("li"), b = bouton("", () => ouvrirInscription(i)), [texte, classe] = etat(i);
      const t = tete.get(i.id), avec = ensemble(i).length - 1;
      if (t !== i) li.className = "accompagnant";
      b.append(element("strong", nomComplet(i)),
        t !== i ? element("span", `Avec ${nomComplet(t)}`) : avec ? element("span", `Vient avec ${avec} autre${avec > 1 ? "s" : ""} personne${avec > 1 ? "s" : ""}`) : "",
        element("span", [i.membre_id ? "Membre" : "Non-membre", i.groupe && `Groupe ${i.groupe}`, i.menu || (ev.menus.length ? "menu à choisir" : "")].filter(Boolean).join(" · ")),
        element("span", [i.tarif, i.montant === null ? "prix à fixer" : i.montant > 0 && euros(i.montant)].filter(Boolean).join(" · ")),
        element("span", texte, "etat " + classe), i.remarque ? element("span", i.remarque) : "");
      li.append(b);
      return li;
    }));
    $("ev-liste-vide").hidden = vus.length > 0;
    $("ev-liste-vide").textContent = toutes.length ? "Personne ne correspond à cette recherche." : "Personne n'est encore inscrit.";
  }

  // ---------- Événement ----------
  const fe = $("ev-form"), ce = fe.elements;
  let evOuvert = null, evDepart = "";

  function ligneTarif(t = { nom: "", prix: null }) {
    const d = element("div", "", "ligne-tarif"), nom = element("input"), prix = element("input");
    nom.value = t.nom; nom.placeholder = "Ex. Adulte"; nom.maxLength = 60; nom.setAttribute("aria-label", "Nom du tarif");
    prix.value = versTexte(t.prix); prix.placeholder = "Prix €"; prix.inputMode = "decimal"; prix.maxLength = 12; prix.setAttribute("aria-label", "Prix en euros");
    const x = bouton("✕", () => d.remove());
    x.setAttribute("aria-label", "Retirer ce tarif");
    d.append(nom, prix, x);
    return d;
  }
  const lireTarifs = () => [...$("ev-tarifs").children].map((d) => { const [n, p] = d.querySelectorAll("input"); return { nom: n.value.trim(), prix: montant(p.value), champs: [n, p] }; })
    .filter((t) => t.nom || t.prix !== null);
  const photoEv = () => JSON.stringify([[...new FormData(fe)], lireTarifs().map((t) => [t.nom, String(t.prix)])]);
  const montrerMenus = () => { $("ev-bloc-menus").hidden = ce.type.value !== "souper"; };

  // modele : événement à copier (nouvel événement, sans date ni inscriptions)
  function ouvrirEvenement(ev, modele) {
    evOuvert = ev;
    const m = ev ?? modele;
    fe.reset();
    if (m) for (const c of ["nom", "type", "lieu", "infos"]) ce[c].value = m[c] ?? "";
    if (m) { ce.heure.value = m.heure?.slice(0, 5) ?? ""; ce.places.value = m.places ?? ""; ce.menus.value = m.menus.join("\n"); }
    if (ev) { ce.date.value = ev.date; ce.date_limite.value = ev.date_limite ?? ""; }
    $("ev-tarifs").replaceChildren(...(m ? m.tarifs : TARIFS[ce.type.value]).map(ligneTarif));
    montrerMenus();
    $("ev-form-titre").textContent = ev ? "Modifier l'événement" : modele ? "Copier l'événement" : "Nouvel événement";
    $("ev-supprimer").hidden = !ev;
    $("ev-erreur").textContent = "";
    evDepart = photoEv();
    $("ev-dialogue").showModal();
    $("ev-dialogue").scrollTop = 0;
  }

  async function quitterEvenement() {
    if (photoEv() !== evDepart && !(await quitterSansEnregistrer())) return;
    $("ev-dialogue").close();
  }
  const occupeEv = (oui) => { for (const id of ["ev-enregistrer", "ev-annuler", "ev-supprimer"]) $(id).disabled = oui; };

  async function enregistrerEvenement(e) {
    e.preventDefault();
    if ($("ev-enregistrer").disabled) return;
    const erreur = (champ, texte) => { $("ev-erreur").textContent = texte; champ.focus(); };
    const texte = (c) => ce[c].value.trim() || null, tarifs = lireTarifs();
    if (!texte("nom")) return erreur(ce.nom, "Donnez un nom à l'événement.");
    if (!ce.date.value || !ce.date.validity.valid) return erreur(ce.date, "Indiquez la date de l'événement.");
    if (!ce.date_limite.validity.valid) return erreur(ce.date_limite, "La date limite n'est pas valide.");
    if (ce.date_limite.value > ce.date.value) return erreur(ce.date_limite, "La date limite d'inscription est après l'événement.");
    const places = ce.places.value.trim();
    if (places && !/^[1-9]\d{0,3}$/.test(places)) return erreur(ce.places, "Le nombre de places n'est pas valide.");
    const dejaInscrits = evOuvert ? de(evOuvert).filter((i) => !i.attente).length : 0;
    const TROP = (n) => `Il y a déjà ${n} inscrit${n > 1 ? "s" : ""} : le nombre de places ne peut pas être plus petit.`;
    if (places && Number(places) < dejaInscrits) return erreur(ce.places, TROP(dejaInscrits));
    if (!tarifs.length) return erreur($("ev-ajouter-tarif"), "Indiquez au moins un tarif.");
    for (const t of tarifs) {
      if (!t.nom) return erreur(t.champs[0], "Donnez un nom à chaque tarif.");
      if (t.prix === null && /^[\d\s.,€]+$/.test(t.nom)) return erreur(t.champs[1], `« ${t.nom} » est dans la case du nom. Écrivez un nom à gauche (exemple : Adulte) et le prix à droite.`);
      if (Number.isNaN(t.prix)) return erreur(t.champs[1], "Ce prix n'est pas valide. Exemple : 25 ou 25,50. Laissez vide s'il n'est pas encore connu.");
      if (tarifs.some((u) => u !== t && simple(u.nom) === simple(t.nom))) return erreur(t.champs[0], "Deux tarifs portent le même nom.");
    }
    const v = {
      nom: texte("nom"), type: ce.type.value, date: ce.date.value, heure: texte("heure"), lieu: texte("lieu"), date_limite: texte("date_limite"),
      places: places ? Number(places) : null, infos: texte("infos"), tarifs: tarifs.map(({ nom, prix }) => ({ nom, prix })),
      menus: ce.type.value === "souper" ? [...new Set(ce.menus.value.split("\n").map((m) => m.trim()).filter(Boolean))] : [],
    };
    const ev = evOuvert;
    $("ev-erreur").textContent = "";
    occupeEv(true);
    const { data, error } = ev
      ? await db.from("evenements").update(v).eq("id", ev.id).eq("modifie_le", ev.modifie_le).select("id")
      : await db.from("evenements").insert(v).select("id");
    let suite = null;
    if (!error && data.length && ev) {
      // Les personnes inscrites avant que le prix soit connu le reçoivent maintenant
      for (const t of v.tarifs) if (t.prix !== null && !suite)
        suite = (await db.from("inscriptions").update({ montant: t.prix }).eq("evenement_id", ev.id).eq("tarif", t.nom).is("montant", null)).error;
    }
    occupeEv(false);
    if (!$("ev-dialogue").open) return;
    if (error) { $("ev-erreur").textContent = error.code === "P0001" ? "Il y a déjà plus d'inscrits que ce nombre de places." : messageErreur(error); return; }
    if (!data.length) { $("ev-erreur").textContent = "Cet événement " + CHANGE; charger(); return; }
    $("ev-dialogue").close();
    $("ev-info").textContent = suite ? "Événement enregistré, mais certains prix n'ont pas pu être complétés. Enregistrez-le à nouveau." : "Événement enregistré.";
    courant = { ...v, id: data[0].id };
    await charger();
  }

  async function supprimerEvenement() {
    const ev = evOuvert, n = de(ev).length;
    if (!(await demander(`Supprimer « ${ev.nom} » ?`, `L'événement${n ? ` et ses ${n} inscription${n > 1 ? "s" : ""}, avec les paiements notés,` : ""} sera effacé définitivement. Cette action ne peut pas être annulée.`,
      "Supprimer définitivement", "Annuler", true))) return;
    occupeEv(true);
    const { error } = await db.from("evenements").delete().eq("id", ev.id);
    occupeEv(false);
    if (!$("ev-dialogue").open) return;
    if (error) { $("ev-erreur").textContent = messageErreur(error); return; }
    $("ev-dialogue").close();
    courant = null;
    $("ev-info").textContent = `« ${ev.nom} » est supprimé.`;
    charger();
  }

  // ---------- Inscrire des personnes ----------
  const fa = $("aj-form");
  let personnes = [], ajoutAvec = null; // { membre, champs } ; ajoutAvec = personne déjà inscrite

  function ouvrirAjout(avec = null) {
    personnes = []; ajoutAvec = avec;
    fa.reset();
    $("aj-personnes").replaceChildren();
    $("aj-titre").textContent = avec ? `Avec ${nomComplet(avec)}` : `Inscrire – ${courant.nom}`;
    $("aj-nombre").value = "1";
    $("aj-erreur").textContent = "";
    chercherMembre(); calculerAjout();
    $("aj-dialogue").showModal();
    $("aj-recherche").focus();
  }

  function chercherMembre() {
    const mots = simple($("aj-recherche").value).split(" ").filter(Boolean);
    const pris = new Set([...de(courant).map((i) => i.membre_id), ...personnes.map((p) => p.membre?.id)]);
    const trouves = mots.length ? Membres.liste().filter((m) => mots.every((x) => simple(m.nom + " " + m.prenom).includes(x))) : [];
    $("aj-resultats").replaceChildren(...trouves.slice(0, 8).map((m) => {
      const b = bouton(`${m.nom} ${m.prenom}${pris.has(m.id) ? " (déjà inscrit)" : ""}`, () => { ajouterPersonne(m); $("aj-recherche").value = ""; chercherMembre(); });
      b.disabled = pris.has(m.id);
      return b;
    }), mots.length && !trouves.length ? element("p", "Aucun membre à ce nom. Utilisez « Ajouter un non-membre ».", "aide") : "");
  }

  // Une personne sans nom est possible si elle accompagne quelqu'un
  const seule = () => !ajoutAvec && !personnes.length;

  function ajouterAccompagnants() {
    const n = Number($("aj-nombre").value);
    $("aj-erreur").textContent = "";
    if (!Number.isInteger(n) || n < 1 || n > 20) { $("aj-erreur").textContent = "Indiquez un nombre entre 1 et 20."; $("aj-nombre").focus(); return; }
    if (seule()) { $("aj-erreur").textContent = "Choisissez d'abord le membre ou le non-membre avec qui ils viennent."; $("aj-recherche").focus(); return; }
    for (let k = 0; k < n; k++) ajouterPersonne(null, true);
  }

  function ajouterPersonne(m, accompagnant = false) {
    const ev = courant, bloc = element("div", "", "personne"), p = { membre: m, accompagnant };
    if (m) bloc.append(element("strong", `${m.nom} ${m.prenom}`));
    else {
      p.nom = element("input"); p.prenom = element("input");
      p.nom.placeholder = accompagnant ? "Nom (facultatif)" : "Nom"; p.prenom.placeholder = accompagnant ? "Prénom (facultatif)" : "Prénom";
      bloc.append(element("strong", accompagnant ? "Accompagnant" : "Non-membre"));
      for (const [c, t] of [[p.nom, "Nom"], [p.prenom, "Prénom"]]) { c.maxLength = 100; c.autocomplete = "off"; c.setAttribute("aria-label", `${t} du non-membre`); }
      bloc.append(p.nom, p.prenom);
    }
    // Pour un car, un non-membre est mis d'office au dernier tarif ; il prend le groupe du membre qu'il accompagne
    p.tarif = choix(optionsTarif(ev), (!m && ev.type === "car" ? ev.tarifs.at(-1) : ev.tarifs[0]).nom, "Tarif");
    p.groupe = choix(optionsGroupe, String((m ? m.groupe : (personnes[0]?.groupe.value ?? ajoutAvec?.groupe)) ?? ""), "Groupe de cyclistes");
    bloc.append(p.tarif);
    if (ev.menus.length) bloc.append(p.menu = choix(optionsMenu(ev), "", "Menu"));
    bloc.append(p.groupe, bouton("Retirer", () => { personnes = personnes.filter((x) => x !== p); bloc.remove(); chercherMembre(); calculerAjout(); }, "discret"));
    personnes.push(p);
    $("aj-personnes").append(bloc);
    calculerAjout();
    if (!m && !accompagnant) p.nom.focus();
  }

  const prixDe = (p) => courant.tarifs.find((t) => t.nom === p.tarif.value)?.prix ?? null;
  const placesLibres = () => courant.places ? Math.max(0, courant.places - de(courant).filter((i) => !i.attente).length) : Infinity;

  function calculerAjout() {
    const n = personnes.length, enAttente = Math.max(0, n - placesLibres()), prix = personnes.map(prixDe);
    $("aj-total").textContent = !n ? "" : `${n} personne${n > 1 ? "s" : ""} · ` + (prix.includes(null) ? "prix à fixer" : `Total : ${euros(prix.reduce((s, x) => s + x, 0))}`);
    $("aj-complet").textContent = enAttente ? `Il ne reste pas assez de places : ${enAttente === 1 ? "la dernière personne ira" : `les ${enAttente} dernières personnes iront`} en liste d'attente.` : "";
    $("aj-enregistrer").disabled = !n;
    $("aj-bloc-mode").hidden = fa.elements.paye.value !== "oui";
  }

  async function quitterAjout() {
    if (personnes.length && !(await quitterSansEnregistrer())) return;
    $("aj-dialogue").close();
  }
  const occupeAj = (oui) => { for (const id of ["aj-enregistrer", "aj-annuler"]) $(id).disabled = oui; };

  function verifierPaiement(ch, erreur) {
    if (ch.paye.value !== "oui") return { paye: false, mode: null, date_paiement: null };
    if (!ch.mode.value) return erreur(ch.mode, "Indiquez si le paiement est en liquide ou par banque.");
    if (!ch.date_paiement.validity.valid) return erreur(ch.date_paiement, "La date de paiement n'est pas valide.");
    if (ch.date_paiement.value > aujourdhui()) return erreur(ch.date_paiement, "La date de paiement est dans le futur.");
    return { paye: true, mode: ch.mode.value, date_paiement: ch.date_paiement.value || null };
  }

  async function enregistrerAjout(e) {
    e.preventDefault();
    if ($("aj-enregistrer").disabled) return;
    const erreur = (champ, texte) => { $("aj-erreur").textContent = texte; champ.focus(); return null; };
    for (const [k, p] of personnes.entries())
      if (!p.membre && !p.nom.value.trim() && (!p.accompagnant || p.prenom.value.trim() || (k === 0 && !ajoutAvec)))
        return erreur(p.nom, k === 0 && !ajoutAvec ? "Indiquez au moins le nom de la première personne." : "Indiquez aussi le nom de cette personne.");
    const paiement = verifierPaiement(fa.elements, erreur);
    if (!paiement) return;
    $("aj-erreur").textContent = "";
    occupeAj(true);
    // On relit la base : un autre responsable a pu inscrire quelqu'un entre-temps
    const ok = await charger();
    if (!$("aj-dialogue").open) return occupeAj(false);
    if (!ok || !courant) { occupeAj(false); $("aj-erreur").textContent = "L'opération a échoué. Vérifiez votre accès à internet, puis réessayez."; return; }
    const libres = placesLibres(), reservation = ajoutAvec?.reservation ?? crypto.randomUUID(), remarque = fa.elements.remarque.value.trim() || null;
    // Les accompagnants sans nom sont numérotés ; on pourra écrire leur nom plus tard
    let numero = ajoutAvec ? Math.max(0, ...ensemble(ajoutAvec).map((x) => Number(/^Accompagnant (\d+)$/.exec(x.nom)?.[1] ?? 0))) : 0;
    const lignes = personnes.map((p, i) => {
      const attente = i >= libres;
      return {
        evenement_id: courant.id, membre_id: p.membre?.id ?? null, reservation, nom: p.membre?.nom ?? (p.nom.value.trim() || `Accompagnant ${++numero}`), prenom: (p.membre?.prenom ?? p.prenom.value.trim()) || null,
        groupe: p.groupe.value ? Number(p.groupe.value) : null, tarif: p.tarif.value, montant: prixDe(p), menu: p.menu?.value || null, attente, remarque,
        ...(attente || prixDe(p) === 0 ? { paye: false, mode: null, date_paiement: null } : paiement),
      };
    });
    const { error } = await db.from("inscriptions").insert(lignes);
    occupeAj(false);
    if (!$("aj-dialogue").open) return;
    if (error) { $("aj-erreur").textContent = {
      23505: "Un de ces membres vient d'être inscrit par un autre responsable. Retirez-le, puis réessayez.",
      P0001: "Un autre responsable vient de prendre les dernières places. Enregistrez à nouveau : les personnes en trop iront en liste d'attente.",
    }[error.code] ?? messageErreur(error); await charger(); if ($("aj-dialogue").open) { chercherMembre(); calculerAjout(); } return; }
    const attente = lignes.filter((l) => l.attente).length;
    $("aj-dialogue").close();
    $("ev-info").textContent = `${lignes.length} personne${lignes.length > 1 ? "s" : ""} ajoutée${lignes.length > 1 ? "s" : ""}${attente ? `, dont ${attente} en liste d'attente` : ""}.`;
    charger();
  }

  // ---------- Une inscription ----------
  const fi = $("in-form"), ci = fi.elements;
  let inOuverte = null, inDepart = "";
  const photoIn = () => JSON.stringify([...new FormData(fi)]);
  const compagnons = (i) => de(courant).filter((x) => x.reservation === i.reservation && x.id !== i.id && !x.attente && x.reste !== 0 && !x.paye);

  function ouvrirInscription(i) {
    const ev = courant;
    inOuverte = i;
    $("in-demande").hidden = i.attente || !ensemble(i).some((x) => !x.attente && !x.paye && x.reste !== 0);
    fi.reset();
    const remplir = (c, options, valeur) => { const s = choix(options, valeur, ""); ci[c].replaceChildren(...s.children); ci[c].value = valeur ?? ""; };
    remplir("tarif", optionsTarif(ev), i.tarif);
    remplir("menu", optionsMenu(ev), i.menu);
    remplir("groupe", optionsGroupe, i.groupe ? String(i.groupe) : "");
    for (const c of ["nom", "prenom", "remarque", "date_paiement"]) ci[c].value = i[c] ?? "";
    ci.montant.value = versTexte(i.montant);
    ci.attente.value = i.attente ? "oui" : "non";
    ci.paye.value = i.paye ? "oui" : "non";
    ci.mode.value = i.mode ?? "";
    ci.nom.readOnly = ci.prenom.readOnly = !!i.membre_id;
    $("in-titre").textContent = nomComplet(i);
    $("in-bloc-menu").hidden = !ev.menus.length && !i.menu;
    const avec = ensemble(i).filter((x) => x.id !== i.id).map(nomComplet);
    // Personnes avec qui on peut l'associer : la principale de chaque inscription
    const tetes = [...new Map(de(ev).filter((x) => x.id !== i.id).map((x) => [x.reservation, x])).values()]
      .map((x) => x.reservation === i.reservation ? ensemble(i).filter((y) => y.id !== i.id).sort((a, b) => !a.membre_id - !b.membre_id || a.id - b.id)[0] : principale(x))
      .sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
    ci.avec.replaceChildren(new Option("Personne, inscrit seul", ""), ...tetes.map((x) => new Option(nomComplet(x), x.reservation)));
    ci.avec.value = avec.length ? i.reservation : "";
    $("in-avec").textContent = avec.length ? `Inscrit avec : ${avec.join(", ")}.` : "";
    const n = compagnons(i).length;
    $("in-tous-texte").textContent = `Noter ce paiement aussi pour ${n > 1 ? `les ${n} autres personnes inscrites` : "l'autre personne inscrite"} en même temps`;
    $("in-erreur").textContent = "";
    $("in-acomptes").hidden = !i.acomptes.length;
    $("in-acomptes-liste").replaceChildren(...i.acomptes.map((a) => {
      const li = element("li");
      li.append(element("span", `${euros(a.montant)} ${a.mode === "banque" ? "par banque" : "en liquide"} le ${dateFr(a.date_paiement)}`), bouton("Effacer", () => effacerAcompte(i, a), "discret"));
      return li;
    }));
    $("in-reste").textContent = i.paye ? "Le reste est payé." : i.reste === null ? "Le prix n'est pas encore fixé." : `Reste à payer : ${euros(i.reste)}. Choisissez « Payé » quand ce reste est reçu.`;
    montrerIn();
    inDepart = photoIn();
    $("in-dialogue").showModal();
    $("in-dialogue").scrollTop = 0;
  }

  async function effacerAcompte(i, a) {
    if (photoIn() !== inDepart && !(await quitterSansEnregistrer())) return;
    if (!(await demander("Effacer cet acompte ?", `${euros(a.montant)} reçus le ${dateFr(a.date_paiement)} ne seront plus comptés, ni ici ni dans la caisse. Pensez à rembourser la personne si l'argent a bien été reçu.`, "Effacer", "Garder", true))) return;
    occupeIn(true);
    const { error } = await db.from("acomptes").delete().eq("id", a.id);
    occupeIn(false);
    if (!$("in-dialogue").open) return;
    if (error) { $("in-erreur").textContent = messageErreur(error); return; }
    $("in-dialogue").close();
    $("ev-info").textContent = `${nomComplet(i)} : acompte de ${euros(a.montant)} effacé.`;
    charger();
  }

  function montrerIn() {
    const paye = ci.paye.value === "oui";
    $("in-bloc-paiement").hidden = ci.attente.value === "oui";
    $("in-bloc-mode").hidden = !paye;
    $("in-tous").hidden = !paye || inOuverte.paye || !compagnons(inOuverte).length;
  }

  async function quitterInscription() {
    if (photoIn() !== inDepart && !(await quitterSansEnregistrer())) return;
    $("in-dialogue").close();
  }
  const occupeIn = (oui) => { for (const id of ["in-accompagnants", "in-enregistrer", "in-annuler", "in-supprimer"]) $(id).disabled = oui; };

  async function enregistrerInscription(e) {
    e.preventDefault();
    if ($("in-enregistrer").disabled) return;
    const erreur = (champ, texte) => { $("in-erreur").textContent = texte; champ.focus(); return null; };
    const i = inOuverte, prix = montant(ci.montant.value), attente = ci.attente.value === "oui";
    if (!ci.nom.value.trim()) return erreur(ci.nom, "Indiquez le nom.");
    if (Number.isNaN(prix)) return erreur(ci.montant, "Le montant n'est pas valide. Exemple : 25 ou 25,50.");
    if (attente && i.verse) return erreur(ci.attente, "Un acompte est noté pour cette personne. Effacez-le d'abord, après l'avoir remboursé.");
    const paiement = attente ? { paye: false, mode: null, date_paiement: null } : verifierPaiement(ci, erreur);
    if (!paiement) return;
    if (attente && i.paye && !(await demander("Paiement déjà noté", "En liste d'attente, le paiement noté sera effacé. Pensez à rembourser la personne si nécessaire.", "Mettre en attente", "Revenir", true))) return;
    if (i.attente && !attente && placesLibres() < 1) return erreur(ci.attente, COMPLET);
    $("in-erreur").textContent = "";
    occupeIn(true);
    // Seul : une nouvelle réservation, sauf s'il l'était déjà
    const reservation = ci.avec.value || (ensemble(i).length > 1 ? crypto.randomUUID() : i.reservation);
    const autres = !$("in-tous").hidden && ci.tous.checked && paiement.paye ? compagnons(i).map((x) => x.id) : [];
    const { data, error } = await db.from("inscriptions").update({
      nom: ci.nom.value.trim(), prenom: ci.prenom.value.trim() || null, groupe: ci.groupe.value ? Number(ci.groupe.value) : null, tarif: ci.tarif.value || null,
      montant: prix, menu: ci.menu.value || null, attente, reservation, remarque: ci.remarque.value.trim() || null, ...paiement,
    }).eq("id", i.id).eq("modifie_le", i.modifie_le).select("id");
    let suite = null;
    if (!error && data.length && autres.length) suite = (await db.from("inscriptions").update(paiement).in("id", autres).eq("paye", false)).error;
    occupeIn(false);
    if (!$("in-dialogue").open) return;
    if (error) { $("in-erreur").textContent = error.code === "P0001" ? COMPLET : messageErreur(error); if (error.code === "P0001") charger(); return; }
    if (!data.length) { $("in-erreur").textContent = "Cette inscription " + CHANGE.replace("modifié ", "modifiée "); charger(); return; }
    $("in-dialogue").close();
    $("ev-info").textContent = suite ? "Enregistré, mais pas le paiement des autres personnes. Notez-le sur leur ligne."
      : `${ci.nom.value.trim()} ${ci.prenom.value.trim()} : enregistré${autres.length ? `, avec le paiement de ${autres.length} autre${autres.length > 1 ? "s" : ""} personne${autres.length > 1 ? "s" : ""}` : ""}.`;
    charger();
  }

  async function supprimerInscription() {
    const i = inOuverte;
    if (!(await demander(`Désinscrire ${nomComplet(i)} ?`, `Son inscription sera effacée${i.paye || i.verse ? ", ainsi que le paiement noté. Pensez à rembourser la personne si nécessaire" : ""}.`, "Désinscrire", "Garder l'inscription", true))) return;
    occupeIn(true);
    const { error } = await db.from("inscriptions").delete().eq("id", i.id);
    occupeIn(false);
    if (!$("in-dialogue").open) return;
    if (error) { $("in-erreur").textContent = messageErreur(error); return; }
    $("in-dialogue").close();
    $("ev-info").textContent = `${nomComplet(i)} : inscription effacée.`;
    charger();
  }

  // ---------- Navigation et boutons ----------
  function vue(nom) {
    for (const v of ["membres", "evenements", "equipements", "caisse"]) {
      $("vue-" + v).hidden = v !== nom;
      $("onglet-" + v).setAttribute("aria-pressed", String(v === nom));
    }
    if (nom === "evenements") charger();
    if (nom === "equipements") Equipements.charger();
    if (nom === "caisse") Caisse.charger();
  }
  const paiementDuJour = (ch, apres) => () => { if (ch.paye.value === "oui" && !ch.date_paiement.value) ch.date_paiement.value = aujourdhui(); apres(); };
  const annulable = (dialogue, bouton, quitter) => {
    $(bouton).addEventListener("click", quitter);
    $(dialogue).addEventListener("cancel", (e) => { e.preventDefault(); if (!$(bouton).disabled) quitter(); });
  };

  $("onglet-membres").addEventListener("click", () => { vue("membres"); Membres.charger(); });   // un paiement a pu être noté ailleurs
  $("onglet-evenements").addEventListener("click", () => vue("evenements"));
  $("onglet-equipements").addEventListener("click", () => vue("equipements"));
  $("onglet-caisse").addEventListener("click", () => vue("caisse"));
  $("ev-nouveau").addEventListener("click", () => ouvrirEvenement(null));
  $("ev-retour").addEventListener("click", () => { courant = null; $("ev-info").textContent = ""; dessiner(); });
  $("ev-modifier").addEventListener("click", () => ouvrirEvenement(courant));
  $("ev-copier").addEventListener("click", () => ouvrirEvenement(null, courant));
  $("ev-inscrire").addEventListener("click", () => ouvrirAjout());
  $("aj-accompagnants").addEventListener("click", ajouterAccompagnants);
  $("in-accompagnants").addEventListener("click", async () => {
    const i = inOuverte;
    if (photoIn() !== inDepart && !(await quitterSansEnregistrer())) return;
    $("in-dialogue").close();
    ouvrirAjout(i);
  });
  $("li-reservations").addEventListener("click", () => Listes.reservations(courant, de(courant)));
  $("li-attente").addEventListener("click", () => Listes.attente(courant, de(courant)));
  $("li-apayer").addEventListener("click", () => Listes.aPayer(courant, de(courant)));
  $("li-depart").addEventListener("click", () => Listes.depart(courant, de(courant)));
  $("li-vide").addEventListener("click", () => Listes.vide(courant));
  for (const id of ["ev-recherche", "ev-filtre"]) $(id).addEventListener("input", dessinerDetail);
  ce.type.addEventListener("change", () => {
    montrerMenus();
    // Un nouvel événement reprend les tarifs habituels de son type
    if (!evOuvert) $("ev-tarifs").replaceChildren(...TARIFS[ce.type.value].map(ligneTarif));
  });
  $("ev-ajouter-tarif").addEventListener("click", () => { const l = ligneTarif(); $("ev-tarifs").append(l); l.firstChild.focus(); });
  fe.addEventListener("submit", enregistrerEvenement);
  $("ev-supprimer").addEventListener("click", supprimerEvenement);
  annulable("ev-dialogue", "ev-annuler", quitterEvenement);

  $("aj-recherche").addEventListener("input", chercherMembre);
  // Entrée dans la recherche choisit le premier membre au lieu d'enregistrer
  $("aj-recherche").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); $("aj-resultats").querySelector("button:not(:disabled)")?.click(); } });
  $("aj-non-membre").addEventListener("click", () => ajouterPersonne(null));
  $("aj-personnes").addEventListener("change", calculerAjout);
  fa.elements.paye.addEventListener("change", paiementDuJour(fa.elements, calculerAjout));
  fa.addEventListener("submit", enregistrerAjout);
  annulable("aj-dialogue", "aj-annuler", quitterAjout);

  ci.tarif.addEventListener("change", () => { const t = courant.tarifs.find((x) => x.nom === ci.tarif.value); if (t) ci.montant.value = versTexte(t.prix); });
  ci.attente.addEventListener("change", montrerIn);
  ci.paye.addEventListener("change", paiementDuJour(ci, montrerIn));
  fi.addEventListener("submit", enregistrerInscription);
  $("in-supprimer").addEventListener("click", supprimerInscription);
  annulable("in-dialogue", "in-annuler", quitterInscription);
  const demanderPaiements = (seul) => Demandes.ouvrir({ titre: courant.nom, filtre: { evenement_id: courant.id }, seul, apres: charger });
  $("ev-demandes").addEventListener("click", () => demanderPaiements());
  $("in-demande").addEventListener("click", async () => {
    const r = inOuverte.reservation;
    await quitterInscription();
    if (!$("in-dialogue").open) demanderPaiements((d) => d.reservation === r);
  });

  return {
    vue,
    vider: () => {
      tour++;
      evenements = []; inscriptions = []; courant = null; personnes = []; ajoutAvec = null; evOuvert = inOuverte = null;
      for (const f of [fe, fa, fi]) f.reset();
      for (const id of ["ev-dialogue", "aj-dialogue", "in-dialogue"]) if ($(id).open) $(id).close();
      for (const id of ["aj-personnes", "aj-resultats", "ev-tarifs", "ev-liste", "ev-compteurs", "ev-argent"]) $(id).replaceChildren();
      for (const id of ["ev-info", "ev-nom", "ev-resume", "ev-details", "ev-place-libre", "in-titre", "in-avec"]) $(id).textContent = "";
      dessiner();
      vue("membres");
    },
  };
})();
