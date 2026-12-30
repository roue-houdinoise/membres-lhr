"use strict";
// Bulletins d'adhésion à imprimer (ou à enregistrer en PDF) et leurs textes modifiables
const Bulletins = (() => {
  const $ = (id) => document.getElementById(id);
  const { euros, dateFr, element, messageErreur, lireTout, quitterSansEnregistrer, imprimer: lancerImpression } = Outils;
  const CLES = ["titre", "paiement", "note", "lettre"];
  const form = $("textes-form"), ch = form.elements;
  let textes = {}, reglages = {}, choix = null, depart = "";

  async function charger() {
    const [{ data, error }, r] = await Promise.all([lireTout("textes", "cle"), lireTout("reglages", "cle")]);
    // Sans les données du compte, le bulletin s'imprime simplement sans code QR
    reglages = r.error ? {} : Object.fromEntries(r.data.map((x) => [x.cle, x.contenu]));
    if (!error) textes = Object.fromEntries(data.map((t) => [t.cle, t.contenu]));
    return error;
  }

  // Remplace {année}, {cyclo} et {sympathisant}
  function remplir(cle, annee) {
    const t = Annees.tarif(annee);
    return (textes[cle] ?? "").replace(/\{ann[ée]e\}/gi, annee)
      .replace(/\{cyclo\}/gi, euros(t.cycliste)).replace(/\{sympathisant\}/gi, euros(t.sympathisant)).trim();
  }

  function champ(titre, valeur, classe) {
    const d = element("div", "", classe);
    d.append(element("strong", titre + " : "), valeur ? element("span", String(valeur)) : "");
    return d;
  }

  function ligne(texte, prix) {
    const tr = element("tr");
    tr.append(element("td", texte), element("td", `☐ ${euros(prix)}`));
    return tr;
  }

  function entete(texte) {
    const h = element("header"), logo = element("img");
    logo.src = "logo.png"; logo.alt = "";
    h.append(logo, element("h1", texte));
    return h;
  }

  function page(m, annee) {
    const p = element("section", "", "page"), t = Annees.tarif(annee);
    const bloc = (classe, ...champs) => { const d = element("div", "", classe); d.append(...champs); return d; };
    const adresse = [m.rue, [m.numero, m.boite && `bte ${m.boite}`].filter(Boolean).join(" ")].filter(Boolean).join(", ");
    p.append(entete(remplir("titre", annee) || `Bulletin d'adhésion ${annee}`),
      bloc("cadre", champ("Date d'inscription", "")),
      bloc("cadre trois", champ("Nom", m.nom), champ("Prénom", m.prenom),
        bloc("", champ("Né(e) le", m.date_naissance && dateFr(m.date_naissance)), champ("Lieu", m.lieu_naissance))),
      bloc("cadre deux",
        bloc("", champ("Adresse", adresse), champ("Code postal", m.code_postal), champ("Localité", m.localite)),
        bloc("", champ("Tél.", m.telephone), champ("GSM", m.gsm), champ("Tél. contact d'urgence", m.contact_urgence), champ("E-mail", m.email))));

    // Seules les coordonnées sont préremplies : le choix, le montant reçu et la date se complètent à la main
    const table = element("table"), corps = element("tbody"), tete = element("tr");
    tete.append(element("th", "Adhésion au club"), element("th", "Prix"));
    corps.append(tete, ligne("Cotisation membre cyclo", t.cycliste), ligne("Cotisation membre sympathisant", t.sympathisant));
    table.append(corps);

    const recu = element("div");
    recu.append(champ("Reçu la somme de", "                    €"), champ("Le", "        /        /"), champ("Signature et cachet", ""));
    const payer = element("div", "", "payer");
    payer.append(element("div", remplir("paiement", annee), "texte"));
    if (reglages.iban && reglages.beneficiaire) {
      const code = Demandes.codeCotisation(annee, m.id), aide = element("div"), sansAccent = (t) => t.normalize("NFD").replace(/[^\x20-\x7e]/g, "");
      aide.append(element("p", "Scannez avec l'application de votre banque et tapez le montant."), element("p", "Communication :"), element("strong", code));
      payer.append(bloc("payer-qr", Demandes.qrSansMontant(reglages, `${code} ${sansAccent(`${m.nom} ${m.prenom}`)}`.slice(0, 140)), aide));
    }
    p.append(table, bloc("cadre deux bas", recu, payer));
    const confirme = element("div");
    confirme.append(element("p", "J'ai vérifié mes coordonnées et corrigé celles qui ne sont pas exactes."), champ("Date", "        /        /"), champ("Signature du membre", ""));
    p.append(bloc("cadre signature", confirme));
    const note = remplir("note", annee);
    if (note) p.append(element("p", note, "texte"));
    return p;
  }

  // Une ligne vide sépare les paragraphes ; une ligne qui commence par « - » devient une puce
  function lettre(annee) {
    const p = element("section", "", "page lettre");
    p.append(entete("La Roue Houdinoise"));
    let liste = null, para = null;
    for (const brut of remplir("lettre", annee).split("\n")) {
      const l = brut.trim();
      if (!l) { para = null; continue; }
      if (/^[-•]\s/.test(l)) {
        if (!liste) p.append(liste = element("ul"));
        liste.append(element("li", l.slice(1).trim()));
        para = null;
        continue;
      }
      liste = null;
      if (para) para.textContent += "\n" + l;
      else p.append(para = element("p", l, "texte"));
    }
    return p;
  }

  // liste : membres affiliés pour cette année
  async function ouvrir(annee, liste) {
    choix = { annee, liste };
    $("bulletins-titre").textContent = liste.length === 1
      ? `Bulletin ${annee} – ${liste[0].nom} ${liste[0].prenom}` : `Bulletins ${annee}`;
    $("bulletins-erreur").textContent = "";
    compter();
    $("bulletins-imprimer").disabled = true;
    $("bulletins").showModal();
    const error = await charger();
    $("bulletins-imprimer").disabled = !!error;
    if (error) $("bulletins-erreur").textContent = messageErreur(error);
  }

  function compter() {
    const n = choix.liste.length, pages = n * ($("avec-lettre").checked ? 2 : 1);
    $("bulletins-nombre").textContent = `${n} bulletin${n > 1 ? "s" : ""}, ${pages} page${pages > 1 ? "s" : ""} A4.`;
  }

  async function imprimer() {
    const { annee, liste } = choix;
    const avecLettre = $("avec-lettre").checked;
    $("impression").replaceChildren(...liste.flatMap((membre) =>
      avecLettre ? [page(membre, annee), lettre(annee)] : [page(membre, annee)]));
    await $("impression").querySelector("img").decode().catch(() => {});
    if (!$("bulletins").open) { $("impression").replaceChildren(); return; }
    $("bulletins").close();
    lancerImpression(liste.length === 1 ? `Bulletin ${annee} - ${liste[0].nom} ${liste[0].prenom}` : `Bulletins ${annee} - La Roue Houdinoise`);
  }

  // --- Textes ---
  const photo = () => JSON.stringify(CLES.map((c) => ch[c].value));

  function ouvrirTextes() {
    for (const c of CLES) ch[c].value = textes[c] ?? "";
    depart = photo();
    $("textes-erreur").textContent = "";
    $("textes").showModal();
    $("textes").scrollTop = 0;
  }

  async function quitterTextes() {
    if (photo() !== depart && !(await quitterSansEnregistrer())) return;
    $("textes").close();
  }

  async function enregistrerTextes(e) {
    e.preventDefault();
    if ($("textes-enregistrer").disabled) return;
    $("textes-erreur").textContent = "";
    $("textes-enregistrer").disabled = $("textes-annuler").disabled = true;
    const { error } = await db.from("textes").upsert(CLES.map((cle) => ({ cle, contenu: ch[cle].value.trim() })));
    $("textes-enregistrer").disabled = $("textes-annuler").disabled = false;
    if (!$("textes").open) return;
    if (error) { $("textes-erreur").textContent = messageErreur(error); return; }
    for (const c of CLES) textes[c] = ch[c].value.trim();
    $("textes").close();
  }

  $("avec-lettre").addEventListener("change", compter);
  $("bulletins-imprimer").addEventListener("click", imprimer);
  $("bulletins-textes").addEventListener("click", ouvrirTextes);
  $("bulletins-annuler").addEventListener("click", () => $("bulletins").close());
  form.addEventListener("submit", enregistrerTextes);
  $("textes-annuler").addEventListener("click", quitterTextes);
  $("textes").addEventListener("cancel", (e) => { e.preventDefault(); if (!$("textes-annuler").disabled) quitterTextes(); });

  return {
    ouvrir,
    // Phrase de paiement, reprise sur le bon de commande d'équipements
    paiement: async () => { if (!("paiement" in textes)) await charger(); return remplir("paiement", new Date().getFullYear()); },
    vider: () => {
      textes = {}; reglages = {}; choix = null; form.reset(); $("impression").replaceChildren();
      for (const id of ["textes", "bulletins"]) if ($(id).open) $(id).close();
    },
  };
})();
