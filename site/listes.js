"use strict";
// Listes à imprimer pour un événement : réservations, à payer, départ du car, feuille vide
const Listes = (() => {
  const { element, euros, dateFr, aujourdhui, imprimer } = Outils;
  const $ = (id) => document.getElementById(id);
  const nom = (i) => [i.nom, i.prenom].filter(Boolean).join(" ");
  const somme = (l) => l.reduce((s, i) => s + Number(i.montant ?? 0), 0);
  const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? "s" : ""}`;
  const telephone = (i) => { const m = i.membre_id && Membres.liste().find((x) => x.id === i.membre_id); return m ? m.gsm || m.telephone || "" : ""; };

  // Personnes regroupées avec celle qui les a amenées, dans l'ordre alphabétique
  function groupes(liste, toutes) {
    const tete = (r) => { const g = toutes.filter((x) => x.reservation === r).sort((a, b) => a.id - b.id); return g.find((x) => x.membre_id) ?? g[0]; };
    const ordre = new Intl.Collator("fr", { sensitivity: "base" });
    return [...new Set(liste.map((i) => i.reservation))].map((r) => {
      const t = tete(r);
      return { tete: t, personnes: liste.filter((i) => i.reservation === r).sort((a, b) => (b === t) - (a === t) || a.id - b.id) };
    }).sort((a, b) => ordre.compare(a.tete.nom, b.tete.nom) || ordre.compare(a.tete.prenom ?? "", b.tete.prenom ?? "") || a.tete.id - b.tete.id);
  }

  // colonnes : [titre, largeur en %, classe]
  function tableau(colonnes, rangees) {
    const table = element("table"), tete = element("thead"), corps = element("tbody"), tr = element("tr"), cols = element("colgroup");
    for (const [titre, largeur, classe] of colonnes) {
      const c = element("col");
      c.style.width = largeur + "%";
      cols.append(c);
      tr.append(element("th", titre, classe));
    }
    tete.append(tr);
    for (const { cellules, classe } of rangees) {
      const l = element("tr", "", classe);
      cellules.forEach((v, k) => l.append(element("td", v === null || v === undefined ? "" : String(v), colonnes[k][2])));
      corps.append(l);
    }
    table.append(cols, tete, corps);
    return table;
  }

  function page(ev, titre, ...contenu) {
    const p = element("section", "", `page liste-ev ${$("li-papier").value}`), h = element("header");
    const heure = ev.heure ? ` à ${ev.heure.slice(0, 5).replace(":", "h")}` : "";
    const date = new Intl.DateTimeFormat("fr-BE", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(ev.date));
    h.append(element("h1", ev.nom), element("p", titre));
    p.append(h, element("p", [`${date}${heure}`, ev.lieu].filter(Boolean).join(" · "), "sous-titre"), ...contenu);
    return p;
  }

  const lancer = (ev, titre, p) => { $("impression").replaceChildren(p); imprimer(`${ev.nom} - ${titre}`); };
  const paiement = (i) => i.montant === 0 ? "Gratuit" : i.paye ? (i.mode === "banque" ? "Banque" : i.mode === "liquide" ? "Liquide" : "Payé") : i.verse ? `Acompte ${euros(i.verse)}` : "À payer";
  const prix = (i) => i.montant === null ? "à fixer" : euros(i.montant);

  function compter(liste, cle, noms, vide) {
    const n = new Map(noms.map((x) => [x, 0]));
    for (const i of liste) n.set(i[cle] || vide, (n.get(i[cle] || vide) ?? 0) + 1);
    return [...n].map(([k, v]) => ({ cellules: [k, v] }));
  }

  function reservations(ev, toutes) {
    const inscrits = toutes.filter((i) => !i.attente);
    const avecMenu = ev.menus.length > 0, souper = ev.type === "souper";
    const recu = inscrits.reduce((s, i) => s + (i.paye ? Number(i.montant ?? 0) : i.verse), 0), reste = inscrits.reduce((s, i) => s + (i.reste ?? 0), 0);
    const bilan = element("div", "", "bilan");
    const total = { cellules: [souper ? "Total des repas" : "Total des places réservées", inscrits.length], classe: "gras" };
    if (avecMenu) bilan.append(tableau([["Repas", 66], ["Nombre", 34, "droite"]], [...compter(inscrits, "menu", ev.menus, "Menu à choisir"), total]));
    bilan.append(tableau([["Tarif", 66], ["Nombre", 34, "droite"]], [...compter(inscrits, "tarif", ev.tarifs.map((t) => t.nom), "Non précisé"),
      ...(avecMenu ? [] : [total]), ...(ev.places ? [{ cellules: ["Places libres", Math.max(0, ev.places - inscrits.length)] }] : [])]),
    tableau([["Paiements", 60], ["Montant", 40, "droite"]], [{ cellules: ["Attendu", euros(somme(inscrits))] }, { cellules: ["Reçu", euros(recu)] },
      { cellules: ["Reste à payer", euros(reste)], classe: "gras" }]));
    let n = 0;
    const colonnes = [["N°", 6], ["Nom et prénom", avecMenu ? 32 : 40], ["Groupe", 9], ...(avecMenu ? [["Repas", 17]] : []), ["Tarif", avecMenu ? 14 : 20], ["Prix", 9, "droite"], ["Payé", avecMenu ? 13 : 16]];
    const rangees = groupes(inscrits, toutes).flatMap(({ tete, personnes }) => personnes.map((i) => ({
      cellules: [++n, i === tete ? nom(i) : `avec ${nom(tete)} : ${nom(i)}`, i.groupe, ...(avecMenu ? [i.menu || "à choisir"] : []), i.tarif, prix(i), paiement(i)],
      classe: i === tete ? "principale" : "",
    })));
    lancer(ev, "réservations", page(ev, "Liste des réservations", bilan, tableau(colonnes, rangees)));
  }

  // À part : la liste des réservations ne dépasse jamais le nombre de places
  function attente(ev, toutes) {
    const liste = toutes.filter((i) => i.attente).sort((a, b) => a.id - b.id);
    lancer(ev, "liste d'attente", page(ev, "Liste d'attente", element("p", "Dans l'ordre d'arrivée. Ces personnes n'ont pas encore de place."),
      tableau([["N°", 8], ["Nom et prénom", 40], ["Tarif", 20], ["Téléphone", 15], ["Remarque", 17]],
        liste.map((i, k) => ({ cellules: [k + 1, nom(i), i.tarif, telephone(i), i.remarque] })))));
  }

  const impayes = (toutes) => toutes.filter((i) => !i.attente && !i.paye && i.reste !== 0);

  // Une ligne par réservation : on réclame le total à la personne principale
  function aPayer(ev, toutes) {
    const liste = impayes(toutes);
    const du = (l) => l.reduce((s, i) => s + (i.reste ?? 0), 0);
    const rangees = groupes(liste, toutes).map(({ tete, personnes }, k) => ({ cellules: [k + 1, nom(tete), telephone(tete), tete.groupe,
      personnes.length === 1 && personnes[0] === tete ? "1 personne" : `${pluriel(personnes.length, "personne")} : ${personnes.map(nom).join(", ")}`,
      personnes.some((i) => i.montant === null) ? "prix à fixer" : euros(du(personnes)), ""] }));
    rangees.push({ cellules: ["", "Total", "", "", pluriel(liste.length, "personne"), euros(du(liste)), ""], classe: "gras" });
    lancer(ev, "à payer", page(ev, "Liste à payer", element("p", `Situation au ${dateFr(aujourdhui())}.`),
      tableau([["N°", 6], ["Réservation au nom de", 25], ["Téléphone", 15], ["Groupe", 9], ["Reste à payer pour", 25], ["Montant", 11, "droite"], ["Reçu", 9]], rangees)));
  }

  function depart(ev, toutes) {
    const inscrits = toutes.filter((i) => !i.attente);
    let n = 0;
    lancer(ev, "départ du car", page(ev, "Liste de départ du car", element("p", `${pluriel(inscrits.length, "passager")}. Cochez chaque personne à l'aller et au retour.`),
      tableau([["N°", 6], ["Nom et prénom", 42], ["Téléphone", 16], ["Aller", 9, "centre"], ["Retour", 10, "centre"], ["Remarque", 17]],
        groupes(inscrits, toutes).flatMap(({ tete, personnes }) => personnes.map((i) => ({
          cellules: [++n, i === tete ? nom(i) : `avec ${nom(tete)} : ${nom(i)}`, telephone(i), "☐", "☐", i.remarque], classe: i === tete ? "principale" : "" }))))));
  }

  // Feuille à remplir à la main au local, une ligne par personne
  function vide(ev) {
    const lignes = ev.places ?? 50, avecMenu = ev.menus.length > 0;
    const tarifs = ev.tarifs.map((t) => `${t.nom} : ${t.prix === null ? "………… €" : t.prix === 0 ? "gratuit" : euros(t.prix)}`).join("  –  ");
    lancer(ev, "feuille d'inscription", page(ev, "Feuille d'inscription",
      element("p", [ev.date_limite && `Inscriptions avant le ${dateFr(ev.date_limite)}.`, ev.places && `${ev.places} places.`, "Une ligne par personne, en majuscules."].filter(Boolean).join(" ")),
      element("p", tarifs), ...(avecMenu ? [element("p", `Repas au choix : ${ev.menus.join(", ")}`)] : []),
      tableau([["N°", 6], ["Nom et prénom", avecMenu ? 30 : 34], ["Vient avec", 18], ["Groupe", 9], ...(avecMenu ? [["Repas", 15]] : [["Tarif", 13]]), ["Liquide", 11, "centre"], ["Banque", 11, "centre"]],
        Array.from({ length: lignes }, (_, k) => ({ cellules: [k + 1, "", "", "", "", "", ""], classe: "haute" })))));
  }

  // Liste sans événement, par exemple pour les équipements
  function libre(titre, soustitre, precision, papier, ...contenu) {
    const p = element("section", "", `page liste-ev ${papier}`), h = element("header");
    h.append(element("h1", titre), element("p", soustitre));
    p.append(h, element("p", precision, "sous-titre"), ...contenu);
    $("impression").replaceChildren(p);
    imprimer(`${soustitre} - ${titre}`);
  }

  return { libre, tableau, reservations, attente, aPayer, depart, vide, impayes };
})();
