"use strict";
// Affiliation d'un membre pour une année : type, statut, cotisation, équipement et paiement
const Affiliations = (() => {
  const $ = (id) => document.getElementById(id);
  const { euros, dateFr, aujourdhui, messageErreur, demander, quitterSansEnregistrer } = Outils;
  const TARIFS = { cycliste: 40, sympathisant: 15 };
  const TYPES = { cycliste: "Cycliste", sympathisant: "Sympathisant" };
  const STATUTS = { simple: "Membre simple", ag: "Assemblée générale", comite: "Comité" };
  const form = $("affil-form"), ch = form.elements;
  let toutes = [], ouverte = null, contexte = null, depart = "";

  const de = (membreId) => toutes.filter((a) => a.membre_id === membreId).sort((a, b) => b.annee - a.annee);
  const pour = (membreId, annee) => toutes.find((a) => a.membre_id === membreId && a.annee === annee);
  const total = (a) => a.cotisation === null ? null : Number(a.cotisation) + Number(a.montant_equipement);
  const versTexte = (n) => n === null || n === undefined ? "" : Number(n).toFixed(2).replace(".", ",").replace(",00", "");

  // "40", "40,5" ou "40,50 €" → nombre ; vide → null ; incorrect → NaN
  function montant(texte) {
    const t = texte.replace(/[\s€]/g, "").replace(",", ".");
    if (!t) return null;
    return /^\d{1,5}(\.\d{1,2})?$/.test(t) ? Number(t) : NaN;
  }

  function resume(a) {
    const t = total(a);
    return [TYPES[a.type], STATUTS[a.statut], t === null ? "montant non précisé" : euros(t),
      a.equipement && `équipement : ${a.equipement}`].filter(Boolean).join(" · ");
  }
  const etat = (a) => !a.paye ? "À payer" : a.date_paiement ? `Payé le ${dateFr(a.date_paiement)}` : "Payé";

  function calculer() {
    const c = montant(ch.cotisation.value), e = montant(ch.montant_equipement.value);
    $("affil-total").textContent = c === null ? "Total : montant non précisé"
      : Number.isNaN(c) || Number.isNaN(e) ? "Total : –" : `Total : ${euros(c + (e || 0))}`;
    $("bloc-date").hidden = ch.paye.value !== "oui";
  }

  function lire() {
    const paye = ch.paye.value === "oui";
    return {
      type: ch.type.value, statut: ch.statut.value, cotisation: montant(ch.cotisation.value),
      equipement: ch.equipement.value.trim() || null, montant_equipement: montant(ch.montant_equipement.value) ?? 0,
      paye, date_paiement: paye ? ch.date_paiement.value || null : null,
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
    ch.cotisation.value = a ? versTexte(a.cotisation) : String(TARIFS[modele.type]);
    ch.equipement.value = a?.equipement ?? "";
    ch.montant_equipement.value = a && Number(a.montant_equipement) ? versTexte(a.montant_equipement) : "";
    ch.paye.value = a?.paye ? "oui" : "non";
    ch.date_paiement.value = a?.date_paiement ?? "";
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
      `${membre.nom} ${membre.prenom} ne sera plus affilié en ${annee} et le paiement noté sera effacé. La fiche du membre est conservée.`,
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
    if (Object.values(TARIFS).includes(montant(ch.cotisation.value))) ch.cotisation.value = String(TARIFS[ch.type.value]);
    calculer();
  });
  ch.paye.addEventListener("change", () => {
    if (ch.paye.value === "oui" && !ch.date_paiement.value) ch.date_paiement.value = aujourdhui();
    calculer();
  });
  form.addEventListener("input", calculer);
  form.addEventListener("submit", enregistrer);
  $("affil-retirer").addEventListener("click", retirer);
  $("affil-annuler").addEventListener("click", quitter);
  $("affiliation").addEventListener("cancel", (e) => { e.preventDefault(); if (!$("affil-annuler").disabled) quitter(); });

  return {
    de, pour, resume, etat, ouvrir, TYPES, STATUTS,
    definir: (liste) => { toutes = liste; },
    annees: () => toutes.map((a) => a.annee),
    vider: () => { toutes = []; ouverte = contexte = null; form.reset(); if ($("affiliation").open) $("affiliation").close(); },
  };
})();
