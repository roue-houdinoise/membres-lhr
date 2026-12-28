"use strict";
// Liste de présence à signer : numéro, nom, prénom et signature, sur deux colonnes
const Presences = (() => {
  const $ = (id) => document.getElementById(id);
  const { element, dateFr, imprimer } = Outils;
  // Nombre de lignes par colonne : normal, et maximum si cela évite une page
  const FORMATS = { a4: { normal: 28, maximum: 30 }, a3: { normal: 50, maximum: 62 } };
  const VIDES = 4; // lignes libres au minimum, pour les nouveaux
  let choix = null;

  function prochainDimanche() {
    const d = new Date();
    d.setDate(d.getDate() + (7 - d.getDay()) % 7);
    return d.toLocaleDateString("sv-SE");
  }

  function mesurer() {
    const n = choix.liste.length + VIDES, f = FORMATS[$("pres-format").value];
    let lignes = f.normal, pages = Math.ceil(n / (2 * lignes));
    if (Math.ceil(n / (2 * f.maximum)) < pages) {
      pages = Math.ceil(n / (2 * f.maximum));
      lignes = Math.ceil(n / (2 * pages));
    }
    return { lignes, pages };
  }

  function compter() {
    const n = choix.liste.length, { pages } = mesurer(), format = $("pres-format").value.toUpperCase();
    $("pres-nombre").textContent = `${n} cycliste${n > 1 ? "s" : ""} en règle de cotisation, ${pages} page${pages > 1 ? "s" : ""} ${format}.`;
  }

  // liste : cyclistes en règle de cotisation, dans l'ordre alphabétique
  function ouvrir(annee, liste) {
    choix = { annee, liste };
    $("pres-dialogue-titre").textContent = `Liste de présence ${annee}`;
    $("pres-date").value = prochainDimanche();
    compter();
    $("presences").showModal();
  }

  function colonne(debut, lignes, liste) {
    const table = element("table"), corps = element("tbody"), tete = element("tr");
    for (const t of ["N°", "Nom", "Prénom", "Signature"]) tete.append(element("th", t));
    corps.append(tete);
    for (let i = debut; i < debut + lignes; i++) {
      const m = liste[i], tr = element("tr");
      tr.append(element("td", String(i + 1)), element("td", m?.nom, m?.nom.length > 14 ? "long" : ""), element("td", m?.prenom, m?.prenom.length > 16 ? "long" : ""), element("td"));
      corps.append(tr);
    }
    table.append(corps);
    return table;
  }

  function lancer() {
    const { liste } = choix, { lignes, pages } = mesurer(), format = $("pres-format").value;
    const titre = $("pres-titre").value.trim() || "Présences", date = $("pres-date").value;
    const feuilles = [];
    for (let p = 0; p < pages; p++) {
      const page = element("section", "", `page presence ${format}`), entete = element("header"), colonnes = element("div", "", "colonnes");
      entete.append(element("h1", `La Roue Houdinoise – ${titre}`),
        element("p", `Date : ${date ? dateFr(date) : "        /        /        "}${pages > 1 ? `   (page ${p + 1}/${pages})` : ""}`));
      const debut = p * 2 * lignes;
      colonnes.append(colonne(debut, lignes, liste), colonne(debut + lignes, lignes, liste));
      // Les lignes se partagent toute la hauteur de la feuille
      colonnes.style.setProperty("--lignes", lignes);
      page.append(entete, colonnes);
      feuilles.push(page);
    }
    $("presences").close();
    $("impression").replaceChildren(...feuilles);
    imprimer(`${titre}${date ? " " + date : ""} - La Roue Houdinoise`);
  }

  $("pres-format").addEventListener("change", compter);
  $("pres-imprimer").addEventListener("click", lancer);
  $("pres-annuler").addEventListener("click", () => $("presences").close());

  return { ouvrir, vider: () => { choix = null; if ($("presences").open) $("presences").close(); } };
})();
