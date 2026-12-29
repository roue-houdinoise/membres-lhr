"use strict";
// Liste et fiches des membres
const Membres = (() => {
  const $ = (id) => document.getElementById(id);
  const { simple, chiffres, element, messageErreur, lireTout, demander, quitterSansEnregistrer, aujourdhui } = Outils;
  const CHAMPS = ["nom", "prenom", "date_naissance", "lieu_naissance", "sexe", "gsm", "telephone", "email", "rue",
    "numero", "boite", "code_postal", "localite", "date_adhesion", "groupe", "contact_urgence", "remarques"];
  const form = $("formulaire");
  let membres = [], ouvert = null, depart = "", tour = 0;
  const annee = () => Number($("annee").value);

  const nomComplet = (m) => m.nom + " " + m.prenom;
  const ordre = new Intl.Collator("fr", { sensitivity: "base" });

  async function charger() {
    const ceTour = ++tour;
    if (!membres.length && !$("info").textContent) $("info").textContent = "Chargement des membres…";
    const [m, a, t] = await Promise.all([lireTout("membres"), lireTout("affiliations"), lireTout("tarifs", "annee")]);
    if (ceTour !== tour) return;
    const erreur = m.error || a.error || t.error;
    if (erreur) { $("info").textContent = messageErreur(erreur); return; }
    if ($("info").textContent.startsWith("Chargement")) $("info").textContent = "";
    Affiliations.definir(a.data);
    Annees.definir(t.data);
    remplirAnnees();
    membres = m.data.sort((a, b) => ordre.compare(a.nom, b.nom) || ordre.compare(a.prenom, b.prenom));
    dessiner();
    if ($("fiche").open) dessinerHistorique();
  }

  // Années déjà utilisées, année en cours et année suivante
  function remplirAnnees() {
    const enCours = new Date().getFullYear(), choisie = annee() || enCours;
    const annees = [...new Set([...Affiliations.annees(), enCours, enCours + 1, choisie])].sort((a, b) => b - a);
    $("annee").replaceChildren(...annees.map((n) => new Option(n, n)));
    $("annee").value = choisie;
  }

  function vider() {
    tour++;
    membres = []; ouvert = null;
    form.reset();
    Affiliations.vider(); Annees.vider(); Bulletins.vider(); Presences.vider();
    $("annee").replaceChildren();
    for (const id of ["recherche", "filtre-etat", "filtre-type", "filtre-statut", "filtre-groupe", "filtre-carte"]) $(id).value = "";
    $("info").textContent = ""; $("export-info").textContent = ""; $("historique").replaceChildren();
    if ($("question").open) $("question").close();
    if ($("fiche").open) $("fiche").close();
    dessiner();
  }

  // Situation d'un membre pour l'année choisie
  function situation(m) {
    const n = annee(), a = Affiliations.pour(m.id, n);
    if (a) return { ...(a.paye ? { code: "paye", texte: "Inscription payée" } : { code: "apayer", texte: "Inscription à payer" }), carte: Affiliations.carte(a) };
    const derniere = Affiliations.de(m.id).find((x) => x.annee < n)?.annee;
    if (!derniere) return { code: "non", texte: `Non affilié en ${n}` };
    if (derniere === n - 1 && n > new Date().getFullYear()) return { code: "arenouveler", texte: "À renouveler" };
    return { code: "ancien", texte: `Ancien membre (dernière année : ${derniere})` };
  }

  // Liste de présence : seulement les cyclistes qui ont payé leur inscription
  const enRegle = (m) => { const a = Affiliations.pour(m.id, annee()); return !!a && a.paye && a.type === "cycliste"; };

  const aRenouveler = () => membres
    .map((membre) => ({ membre, avant: Affiliations.pour(membre.id, annee() - 1) }))
    .filter(({ membre, avant }) => avant && !Affiliations.pour(membre.id, annee()));

  function trouver() {
    const mots = simple($("recherche").value).split(" ").filter(Boolean);
    const numero = chiffres($("recherche").value);
    const estNumero = numero.length >= 3 && !/[a-z@]/i.test($("recherche").value);
    const etat = $("filtre-etat").value, type = $("filtre-type").value, statut = $("filtre-statut").value, groupe = $("filtre-groupe").value, carte = $("filtre-carte").value;
    return membres.filter((m) => {
      const a = Affiliations.pour(m.id, annee());
      if (etat === "affilie" ? !a : etat === "non" ? a : etat && situation(m).code !== etat) return false;
      if (type && a?.type !== type) return false;
      // Le comité fait partie de l'assemblée générale
      if (statut === "ag" ? !["ag", "comite"].includes(a?.statut) : statut && a?.statut !== statut) return false;
      const c = Affiliations.carte(a)?.code;
      if (carte === "oui" ? !c : carte === "sans" ? !a || c : carte && c !== carte) return false;
      if (groupe && String(m.groupe ?? "aucun") !== groupe) return false;
      if (estNumero && [m.gsm, m.telephone].some((t) => chiffres(t).includes(numero))) return true;
      const texte = simple([m.nom, m.prenom, m.email, m.gsm, m.telephone].join(" "));
      return mots.every((mot) => texte.includes(mot));
    });
  }

  function dessiner() {
    const vus = trouver();
    $("nombre").textContent = vus.length === membres.length ? `(${membres.length})` : `(${vus.length} sur ${membres.length})`;
    const affiliations = membres.map((m) => Affiliations.pour(m.id, annee())).filter(Boolean);
    const payes = affiliations.filter((a) => a.paye).length;
    $("nb-affilies").textContent = affiliations.length;
    $("nb-payes").textContent = payes;
    $("nb-apayer").textContent = affiliations.length - payes;
    const cartes = affiliations.map((a) => Affiliations.carte(a)).filter(Boolean);
    $("nb-cartes").textContent = cartes.length;
    $("nb-cartes-apayer").textContent = cartes.filter((c) => c.code === "apayer").length;
    const candidats = annee() >= new Date().getFullYear() ? aRenouveler().length : 0;
    $("renouveler").hidden = !candidats;
    $("renouveler").textContent = `Renouveler les membres de ${annee() - 1} (${candidats})`;
    const aImprimer = vus.filter((m) => Affiliations.pour(m.id, annee())).length;
    $("imprimer").disabled = !aImprimer;
    const presents = vus.filter(enRegle).length;
    $("presence").disabled = !presents;
    $("presence").textContent = `Imprimer la liste de présence ${annee() || ""} (${presents})`;
    $("imprimer").textContent = `Imprimer les bulletins d'adhésion ${annee() || ""} (${aImprimer})`;
    $("liste").replaceChildren(...vus.map((m) => {
      const li = element("li"), bouton = element("button"), a = Affiliations.pour(m.id, annee()), s = situation(m);
      bouton.type = "button";
      bouton.append(element("strong", nomComplet(m)),
        element("span", [m.gsm || m.telephone, m.localite, m.groupe && `Groupe ${m.groupe}`].filter(Boolean).join(" · ")),
        a ? element("span", `${Affiliations.TYPES[a.type]} · ${Affiliations.STATUTS[a.statut]}`) : "",
        element("span", s.texte, "etat " + s.code),
        s.carte ? element("span", `Carte FBC : ${s.carte.texte}`, "etat " + { payee: "paye", apayer: "apayer" }[s.carte.code]) : "");
      bouton.addEventListener("click", () => ouvrir(m));
      li.append(bouton);
      return li;
    }));
    $("vide").hidden = vus.length > 0;
    $("vide").textContent = membres.length ? "Aucun membre ne correspond à cette recherche ou à ces filtres." : "Aucun membre pour l'instant.";
  }

  function boutonBulletin(m) {
    const n = annee(), b = element("button", `Imprimer le bulletin ${n}`);
    b.type = "button";
    b.addEventListener("click", () => Bulletins.ouvrir(n, [m]));
    return b;
  }

  function boutonEquipements(m) {
    const b = element("button", "Commandes d'équipement");
    b.type = "button";
    b.addEventListener("click", async () => {
      await quitter();
      if ($("fiche").open) return;
      Equipements.pourMembre(m);
      Evenements.vue("equipements");
      window.scrollTo(0, 0);
    });
    return b;
  }

  // Affiliations du membre dont la fiche est ouverte
  function dessinerHistorique(message) {
    const m = ouvert, bloc = $("historique");
    bloc.hidden = !m;
    if (!m) return;
    const apres = (texte) => { charger().then(() => { if ($("fiche").open && ouvert === m) dessinerHistorique(texte); }); };
    const bouton = (texte, classe, n) => {
      const b = element("button", texte, classe);
      b.type = "button";
      b.addEventListener("click", () => Affiliations.ouvrir(m, n, apres));
      return b;
    };
    const lignes = Affiliations.de(m.id).map((a) => {
      const b = bouton("", "ligne", a.annee);
      b.append(element("strong", String(a.annee)), element("span", Affiliations.etat(a), "etat " + (a.paye ? "paye" : "apayer")),
        element("span", Affiliations.resume(a), "detail"), a.carte ? element("span", Affiliations.resumeCarte(a), "detail") : "");
      return b;
    });
    const info = element("p", message, "info");
    info.setAttribute("role", "status");
    bloc.replaceChildren(element("h3", "Affiliations"), info, ...lignes,
      Affiliations.pour(m.id, annee()) ? boutonBulletin(m) : bouton(`Affilier pour ${annee()}`, "principal", annee()), boutonEquipements(m));
  }

  function lire() {
    const v = {};
    for (const c of CHAMPS) v[c] = form.elements[c].value.trim() || null;
    if (v.groupe) v.groupe = Number(v.groupe);
    return v;
  }

  function ouvrir(m) {
    ouvert = m;
    form.reset();
    if (m) for (const c of CHAMPS) form.elements[c].value = m[c] ?? "";
    depart = JSON.stringify(lire());
    $("fiche-titre").textContent = m ? nomComplet(m) : "Nouveau membre";
    $("supprimer").hidden = !m;
    $("fiche-erreur").textContent = ""; $("info").textContent = "";
    dessinerHistorique();
    $("fiche").showModal();
    $("fiche").scrollTop = 0;
  }

  async function quitter() {
    if (JSON.stringify(lire()) !== depart &&
      !(await quitterSansEnregistrer())) return;
    $("fiche").close();
  }

  function verifier() {
    const erreur = (c, texte) => { $("fiche-erreur").textContent = texte; form.elements[c].focus(); return false; };
    const v = lire();
    if (!v.nom) return erreur("nom", "Indiquez le nom.");
    if (!v.prenom) return erreur("prenom", "Indiquez le prénom.");
    for (const [c, l] of [["date_naissance", "de naissance"], ["date_adhesion", "d'adhésion"]])
      if (!form.elements[c].validity.valid) return erreur(c, `La date ${l} n'est pas valide.`);
    if (v.date_naissance > aujourdhui()) return erreur("date_naissance", "La date de naissance est dans le futur.");
    if (!form.elements.email.validity.valid) return erreur("email", "L'adresse e-mail n'est pas valide.");
    return true;
  }

  function occupe(oui) { for (const id of ["enregistrer", "supprimer", "annuler"]) $(id).disabled = oui; }

  async function enregistrer(e) {
    e.preventDefault();
    if ($("enregistrer").disabled) return;
    $("fiche-erreur").textContent = "";
    if (!verifier()) return;
    const v = lire(), m = ouvert;
    const memeNom = (a, b) => simple(nomComplet(a)) === simple(nomComplet(b));
    if (!(m && memeNom(m, v)) && membres.some((x) => x.id !== m?.id && memeNom(x, v)) &&
      !(await demander("Ce membre existe déjà", `Une fiche au nom de ${nomComplet(v)} existe déjà. Voulez-vous quand même enregistrer celle-ci ?`,
        "Enregistrer quand même", "Revenir à la fiche"))) return;
    occupe(true);
    // Une fiche modifiée entre-temps par un autre responsable n'est pas écrasée
    const { data, error } = m
      ? await db.from("membres").update(v).eq("id", m.id).eq("modifie_le", m.modifie_le).select("id")
      : await db.from("membres").insert(v).select("id");
    occupe(false);
    if (!$("fiche").open) return;
    if (error) { $("fiche-erreur").textContent = messageErreur(error); return; }
    if (!data.length) {
      $("fiche-erreur").textContent = "Cette fiche a été modifiée ou supprimée entre-temps. Fermez-la, puis rouvrez-la pour voir la dernière version.";
      charger();
      return;
    }
    $("fiche").close();
    $("info").textContent = `${nomComplet(v)} : fiche enregistrée.`;
    await charger();
    // Un nouveau membre peut être affilié tout de suite
    const cree = !m && membres.find((x) => x.id === data[0].id);
    if (cree && !document.querySelector("dialog[open]"))
      Affiliations.ouvrir(cree, annee(), (texte) => { if (texte) $("info").textContent = `${nomComplet(cree)} : ${texte}`; charger(); }, true);
  }

  async function supprimer() {
    const m = ouvert;
    if (!(await demander(`Supprimer ${nomComplet(m)} ?`, "La fiche et toutes ses affiliations seront effacées définitivement. Son nom reste dans les événements et les commandes d'équipement. Cette action ne peut pas être annulée.",
      "Supprimer définitivement", "Garder la fiche", true))) return;
    occupe(true);
    const { error } = await db.from("membres").delete().eq("id", m.id);
    occupe(false);
    if (!$("fiche").open) return;
    if (error) { $("fiche-erreur").textContent = messageErreur(error); return; }
    $("fiche").close();
    $("info").textContent = `${nomComplet(m)} : fiche supprimée.`;
    charger();
  }

  form.addEventListener("submit", enregistrer);
  $("supprimer").addEventListener("click", supprimer);
  $("annuler").addEventListener("click", quitter);
  $("fiche").addEventListener("cancel", (e) => { e.preventDefault(); if (!$("annuler").disabled) quitter(); });
  $("ajouter").addEventListener("click", () => ouvrir(null));
  const informer = (texte) => { $("info").textContent = texte; charger(); };
  $("ouvrir-tarifs").addEventListener("click", () => Annees.ouvrirTarifs(annee(), informer));
  $("presence").addEventListener("click", () => Presences.ouvrir(annee(), trouver().filter(enRegle)));
  // Les bulletins suivent la recherche et les filtres
  $("imprimer").addEventListener("click", () => Bulletins.ouvrir(annee(),
    trouver().filter((m) => Affiliations.pour(m.id, annee()))));
  $("exporter").addEventListener("click", async () => {
    $("exporter").disabled = true;
    $("export-info").textContent = "Préparation du fichier…";
    const { error, nombre } = await Export.telecharger();
    $("exporter").disabled = false;
    $("export-info").textContent = error ? messageErreur(error) : `Fichier téléchargé : ${nombre} membres.`;
  });
  $("renouveler").addEventListener("click", () => Annees.ouvrirRenouvellement(annee(), aRenouveler(), informer));
  for (const id of ["recherche", "annee", "filtre-etat", "filtre-type", "filtre-statut", "filtre-groupe", "filtre-carte"]) $(id).addEventListener("input", dessiner);

  return { charger, vider, liste: () => membres };
})();
