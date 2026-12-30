"use strict";
// Affiliation d'un membre pour une année : type, statut, cotisation, équipement et paiement
const Affiliations = (() => {
  const $ = (id) => document.getElementById(id);
  const { euros, montant, versTexte, dateFr, aujourdhui, messageErreur, demander, quitterSansEnregistrer } = Outils;
  const MODES = { liquide: "en liquide", banque: "par banque" };
  const TYPES = { cycliste: "Cycliste", sympathisant: "Sympathisant" };
  const STATUTS = { simple: "Membre simple", ag: "Assemblée générale", comite: "Comité" };
  const form = $("affil-form"), ch = form.elements;
  let toutes = [], ouverte = null, contexte = null, depart = "";

  const de = (membreId) => toutes.filter((a) => a.membre_id === membreId).sort((a, b) => b.annee - a.annee);
  const pour = (membreId, annee) => toutes.find((a) => a.membre_id === membreId && a.annee === annee);
  const total = (a) => a.cotisation === null ? null : Number(a.cotisation) + Number(a.montant_equipement);

  function resume(a) {
    const t = total(a);
    return [TYPES[a.type], STATUTS[a.statut], t === null ? "montant non précisé" : euros(t),
      a.equipement && `équipement : ${a.equipement}`].filter(Boolean).join(" · ");
  }
  // Carte de la fédération : null si elle n'est pas demandée
  function carte(a) {
    if (!a?.carte) return null;
    if (a.carte_payee === null) return { code: "nonprecise", texte: "paiement non précisé" };
    return a.carte_payee ? { code: "payee", texte: ["payée", a.carte_date && `le ${dateFr(a.carte_date)}`, MODES[a.carte_mode]].filter(Boolean).join(" ") } : { code: "apayer", texte: "à payer" };
  }
  const resumeCarte = (a) => `Carte FBC : ${a.carte_prix === null ? "prix non précisé" : euros(a.carte_prix)} · ${carte(a).texte}`;
  const etat = (a) => !a.paye ? "À payer" : ["Payé", a.date_paiement && `le ${dateFr(a.date_paiement)}`, MODES[a.mode]].filter(Boolean).join(" ");

  function calculer() {
    const c = montant(ch.cotisation.value), e = montant(ch.montant_equipement.value);
    $("affil-total").textContent = c === null ? "Total inscription : montant non précisé"
      : Number.isNaN(c) || Number.isNaN(e) ? "Total inscription : –" : `Total inscription : ${euros(c + (e || 0))}`;
    $("bloc-date").hidden = $("bloc-mode").hidden = ch.paye.value !== "oui";
    $("bloc-carte").hidden = ch.carte.value !== "oui";
    $("bloc-carte-date").hidden = $("bloc-carte-mode").hidden = ch.carte_payee.value !== "oui";
  }

  function lire() {
    const paye = ch.paye.value === "oui", avecCarte = ch.carte.value === "oui";
    const cartePayee = avecCarte ? { oui: true, non: false }[ch.carte_payee.value] ?? null : null;
    return {
      type: ch.type.value, statut: ch.statut.value, cotisation: montant(ch.cotisation.value),
      equipement: ch.equipement.value.trim() || null, montant_equipement: montant(ch.montant_equipement.value) ?? 0,
      paye, date_paiement: paye ? ch.date_paiement.value || null : null, mode: paye ? ch.mode.value || null : null,
      carte: avecCarte, carte_prix: avecCarte ? montant(ch.carte_prix.value) : null,
      carte_payee: cartePayee, carte_date: cartePayee ? ch.carte_date.value || null : null, carte_mode: cartePayee ? ch.carte_mode.value || null : null,
    };
  }
  const photo = () => JSON.stringify([...new FormData(form)]);

  // apres(message) est appelé quand la base a changé
  function ouvrir(membre, annee, apres, nouveau) {
    const a = pour(membre.id, annee) ?? null;
    ouverte = a; contexte = { membre, annee, apres };
    form.reset();
    const modele = a ?? de(membre.id).find((x) => x.annee < annee) ?? { type: "cycliste", statut: "simple" };
    ch.type.value = modele.type;
    ch.statut.value = modele.statut;
    ch.cotisation.value = a ? versTexte(a.cotisation) : versTexte(Annees.tarif(annee)[modele.type]);
    ch.equipement.value = a?.equipement ?? "";
    ch.montant_equipement.value = a && Number(a.montant_equipement) ? versTexte(a.montant_equipement) : "";
    ch.paye.value = a?.paye ? "oui" : "non";
    ch.date_paiement.value = a?.date_paiement ?? ""; ch.mode.value = a?.mode ?? "";
    ch.carte.value = a?.carte ? "oui" : "non";
    ch.carte_prix.value = versTexte(a?.carte_prix);
    // « Non précisé » n'est proposé que si c'est déjà le cas (données reprises de l'Excel)
    const nonPrecise = !!a?.carte && a.carte_payee === null;
    $("carte-non-precise").hidden = $("carte-non-precise").disabled = !nonPrecise;
    ch.carte_payee.value = nonPrecise ? "" : a?.carte_payee ? "oui" : "non";
    ch.carte_date.value = a?.carte_date ?? ""; ch.carte_mode.value = a?.carte_mode ?? "";
    $("affil-titre").textContent = `${membre.nom} ${membre.prenom} – ${annee}`;
    $("affil-fin").textContent = `Affiliation valable jusqu'au 31/12/${annee}.`;
    $("affil-annuler").textContent = nouveau ? "Plus tard" : "Annuler";
    $("affil-retirer").hidden = !a;
    $("affil-erreur").textContent = "";
    calculer();
    depart = photo();
    $("affiliation").showModal();
    $("affiliation").scrollTop = 0;
  }

  async function quitter() {
    if (photo() !== depart && !(await quitterSansEnregistrer())) return;
    $("affiliation").close();
  }

  function occupe(oui) { for (const id of ["affil-enregistrer", "affil-retirer", "affil-annuler"]) $(id).disabled = oui; }

  async function enregistrer(e) {
    e.preventDefault();
    if ($("affil-enregistrer").disabled) return;
    const erreur = (c, texte) => { $("affil-erreur").textContent = texte; ch[c].focus(); };
    const v = lire(), a = ouverte, { membre, annee, apres } = contexte;
    if (Number.isNaN(v.cotisation)) return erreur("cotisation", "Le montant de la cotisation n'est pas valide. Exemple : 40 ou 40,50.");
    if (v.cotisation === null && !(a && a.cotisation === null)) return erreur("cotisation", "Indiquez le montant de la cotisation (0 si elle est offerte).");
    if (Number.isNaN(v.montant_equipement)) return erreur("montant_equipement", "Le montant de l'équipement n'est pas valide. Exemple : 35 ou 35,50.");
    if (v.montant_equipement > 0 && !v.equipement) return erreur("equipement", "Indiquez de quel équipement il s'agit.");
    if (v.paye && !ch.date_paiement.validity.valid) return erreur("date_paiement", "La date de paiement n'est pas valide.");
    if (v.date_paiement > aujourdhui()) return erreur("date_paiement", "La date de paiement est dans le futur.");
    // Les paiements notés avant l'ajout du mode peuvent rester sans mode
    if (v.paye && !v.mode && !(a?.paye && !a.mode)) return erreur("mode", "Indiquez si le paiement est en liquide ou par banque.");
    if (Number.isNaN(v.carte_prix)) return erreur("carte_prix", "Le prix de la carte n'est pas valide. Exemple : 25 ou 25,50. Laissez vide s'il n'est pas connu.");
    if (v.carte_payee && !ch.carte_date.validity.valid) return erreur("carte_date", "La date de paiement de la carte n'est pas valide.");
    if (v.carte_date > aujourdhui()) return erreur("carte_date", "La date de paiement de la carte est dans le futur.");
    if (v.carte_payee && !v.carte_mode && !(a?.carte_payee && !a.carte_mode)) return erreur("carte_mode", "Indiquez si la carte est payée en liquide ou par banque.");
    $("affil-erreur").textContent = "";
    occupe(true);
    const { data, error } = a
      ? await db.from("affiliations").update(v).eq("id", a.id).eq("modifie_le", a.modifie_le).select("id")
      : await db.from("affiliations").insert({ ...v, membre_id: membre.id, annee }).select("id");
    occupe(false);
    if (!$("affiliation").open) return;
    if (error?.code === "23505" || (!error && !data.length)) {
      $("affil-erreur").textContent = "Cette affiliation a été modifiée entre-temps. Fermez-la, puis rouvrez-la pour voir la dernière version.";
      apres();
      return;
    }
    if (error) { $("affil-erreur").textContent = messageErreur(error); return; }
    $("affiliation").close();
    apres(`Affiliation ${annee} enregistrée.`);
  }

  async function retirer() {
    const a = ouverte, { membre, annee, apres } = contexte;
    if (!(await demander(`Retirer l'affiliation ${annee} ?`,
      `${membre.nom} ${membre.prenom} ne sera plus affilié en ${annee} et les paiements notés (inscription et carte) seront effacés. La fiche du membre est conservée.`,
      "Retirer l'affiliation", "Garder", true))) return;
    occupe(true);
    const { error } = await db.from("affiliations").delete().eq("id", a.id);
    occupe(false);
    if (!$("affiliation").open) return;
    if (error) { $("affil-erreur").textContent = messageErreur(error); return; }
    $("affiliation").close();
    apres(`Affiliation ${annee} retirée.`);
  }

  ch.type.addEventListener("change", () => {
    // Le montant suit le type, sauf s'il a été changé à la main
    const t = Annees.tarif(contexte.annee);
    if ([t.cycliste, t.sympathisant].includes(montant(ch.cotisation.value))) ch.cotisation.value = versTexte(t[ch.type.value]);
    calculer();
  });
  ch.paye.addEventListener("change", () => {
    if (ch.paye.value === "oui" && !ch.date_paiement.value) ch.date_paiement.value = aujourdhui();
    // Au local, presque tout le monde paie en liquide
    if (ch.paye.value === "oui" && !ch.mode.value) ch.mode.value = "liquide";
    calculer();
  });
  ch.carte.addEventListener("change", () => {
    if (ch.carte.value === "oui" && !ch.carte_prix.value) ch.carte_prix.value = versTexte(Annees.tarif(contexte.annee).carte);
    calculer();
  });
  ch.carte_payee.addEventListener("change", () => {
    if (ch.carte_payee.value === "oui" && !ch.carte_date.value) ch.carte_date.value = aujourdhui();
    if (ch.carte_payee.value === "oui" && !ch.carte_mode.value) ch.carte_mode.value = "liquide";
    calculer();
  });
  form.addEventListener("input", calculer);
  form.addEventListener("submit", enregistrer);
  $("affil-retirer").addEventListener("click", retirer);
  $("affil-annuler").addEventListener("click", quitter);
  $("affiliation").addEventListener("cancel", (e) => { e.preventDefault(); if (!$("affil-annuler").disabled) quitter(); });

  return {
    de, pour, resume, etat, carte, resumeCarte, ouvrir, TYPES, STATUTS,
    definir: (liste) => { toutes = liste; },
    annees: () => toutes.map((a) => a.annee),
    vider: () => { toutes = []; ouverte = contexte = null; form.reset(); if ($("affiliation").open) $("affiliation").close(); },
  };
})();
