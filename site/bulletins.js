"use strict";
// Bulletins d'adhésion à imprimer (ou à enregistrer en PDF) et leurs textes modifiables
const Bulletins = (() => {
  const $ = (id) => document.getElementById(id);
  const { euros, dateFr, element, messageErreur, lireTout, quitterSansEnregistrer } = Outils;
  const CLES = ["titre", "paiement", "note", "lettre"];
  const form = $("textes-form"), ch = form.elements;
  let textes = {}, choix = null, depart = "", titrePage = document.title;

  async function charger() {
    const { data, error } = await lireTout("textes", "cle");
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

  function ligne(coche, texte, montant, classe) {
    const tr = element("tr", "", classe);
    tr.append(element("td", (coche === null ? "" : coche ? "☒ " : "☐ ") + texte), element("td", montant));
    return tr;
  }

  function entete(texte) {
    const h = element("header"), logo = element("img");
    logo.src = "logo.png"; logo.alt = "";
    h.append(logo, element("h1", texte));
    return h;
  }

  function page(m, a, annee) {
    const p = element("section", "", "page"), t = Annees.tarif(annee);
    const prix = (type) => a.type === type && a.cotisation !== null ? Number(a.cotisation) : t[type];
    const bloc = (classe, ...champs) => { const d = element("div", "", classe); d.append(...champs); return d; };
    const adresse = [m.rue, [m.numero, m.boite && `bte ${m.boite}`].filter(Boolean).join(" ")].filter(Boolean).join(", ");
    p.append(entete(remplir("titre", annee) || `Bulletin d'adhésion ${annee}`),
      bloc("cadre", champ("Date d'inscription", "")),
      bloc("cadre trois", champ("Nom", m.nom), champ("Prénom", m.prenom),
        bloc("", champ("Né(e) le", m.date_naissance && dateFr(m.date_naissance)), champ("Lieu", m.lieu_naissance))),
      bloc("cadre deux",
        bloc("", champ("Adresse", adresse), champ("Code postal", m.code_postal), champ("Localité", m.localite)),
        bloc("", champ("Tél.", m.telephone), champ("GSM", m.gsm), champ("Tél. contact d'urgence", m.contact_urgence), champ("E-mail", m.email))));

    // La carte de la fédération n'y figure pas : elle est gérée à part de l'inscription
    const table = element("table"), corps = element("tbody"), equipement = Number(a.montant_equipement);
    const tete = element("tr");
    tete.append(element("th", "Adhésion au club"), element("th", "Prix"));
    corps.append(tete, ligne(a.type === "cycliste", "Cotisation membre cyclo", euros(prix("cycliste"))),
      ligne(a.type === "sympathisant", "Cotisation membre sympathisant", euros(prix("sympathisant"))));
    if (a.equipement || equipement) corps.append(ligne(true, `Équipement : ${a.equipement || "non précisé"}`, euros(equipement)));
    corps.append(ligne(null, "Total", euros(prix(a.type) + equipement), "total-ligne"));
    table.append(corps);

    const recu = element("div");
    const paye = a.paye && a.cotisation !== null;
    recu.append(champ("Reçu la somme de", paye ? euros(Number(a.cotisation) + equipement) : "                    €"),
      champ("Le", paye && a.date_paiement ? dateFr(a.date_paiement) : "        /        /"), champ("Signature et cachet", ""));
    p.append(table, bloc("cadre deux bas", recu, element("div", remplir("paiement", annee), "texte")));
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

  // liste : [{ membre, affiliation }]
  async function ouvrir(annee, liste) {
    choix = { annee, liste };
    $("bulletins-titre").textContent = liste.length === 1
      ? `Bulletin ${annee} – ${liste[0].membre.nom} ${liste[0].membre.prenom}` : `Bulletins ${annee}`;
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
    $("impression").replaceChildren(...liste.flatMap(({ membre, affiliation }) =>
      avecLettre ? [page(membre, affiliation, annee), lettre(annee)] : [page(membre, affiliation, annee)]));
    await $("impression").querySelector("img").decode().catch(() => {});
    if (!$("bulletins").open) { $("impression").replaceChildren(); return; }
    $("bulletins").close();
    // Le titre de la page devient le nom proposé pour le PDF
    document.title = liste.length === 1 ? `Bulletin ${annee} - ${liste[0].membre.nom} ${liste[0].membre.prenom}` : `Bulletins ${annee} - La Roue Houdinoise`;
    window.print();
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

  window.addEventListener("afterprint", () => { document.title = titrePage; });
  $("avec-lettre").addEventListener("change", compter);
  $("bulletins-imprimer").addEventListener("click", imprimer);
  $("bulletins-textes").addEventListener("click", ouvrirTextes);
  $("bulletins-annuler").addEventListener("click", () => $("bulletins").close());
  form.addEventListener("submit", enregistrerTextes);
  $("textes-annuler").addEventListener("click", quitterTextes);
  $("textes").addEventListener("cancel", (e) => { e.preventDefault(); if (!$("textes-annuler").disabled) quitterTextes(); });

  return {
    ouvrir,
    vider: () => {
      textes = {}; choix = null; form.reset(); $("impression").replaceChildren();
      for (const id of ["textes", "bulletins"]) if ($(id).open) $(id).close();
    },
  };
})();
