"use strict";
// Petites fonctions partagées par les écrans
const Outils = (() => {
  const $ = (id) => document.getElementById(id);
  const simple = (t) => String(t ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
  const chiffres = (t) => String(t ?? "").replace(/\D/g, "");
  const euros = (n) => new Intl.NumberFormat("fr-BE", { style: "currency", currency: "EUR" }).format(n);
  const arrondi = (n) => Math.round(n * 100) / 100;
  const dateFr = (d) => d.split("-").reverse().join("/");
  const aujourdhui = () => new Date().toLocaleDateString("sv-SE");

  const versTexte = (n) => n === null || n === undefined ? "" : Number(n).toFixed(2).replace(".", ",").replace(",00", "");

  // "40", "40,5" ou "40,50 €" → nombre ; vide → null ; incorrect → NaN
  function montant(texte) {
    const t = texte.replace(/[\s€]/g, "").replace(",", ".");
    if (!t) return null;
    return /^\d{1,5}(\.\d{1,2})?$/.test(t) ? Number(t) : NaN;
  }

  function messageErreur(e) {
    if (e.code === "42501" || e.code === "PGRST301" || e.code === "PGRST303")
      return "Votre accès a expiré ou n'est plus autorisé. Déconnectez-vous, puis reconnectez-vous.";
    return "L'opération a échoué. Vérifiez votre accès à internet, puis réessayez.";
  }

  // La base renvoie au maximum 1000 lignes à la fois
  async function lireTout(table, ordre = "id") {
    const tout = [];
    for (;;) {
      const { data, error } = await db.from(table).select("*").order(ordre).range(tout.length, tout.length + 999);
      if (error) return { error };
      tout.push(...data);
      if (data.length < 1000) return { data: tout };
    }
  }

  // Ajoute à chaque inscription ses acomptes, le total déjà versé et ce qui reste à payer (vide si le prix n'est pas fixé)
  function joindreAcomptes(inscriptions, acomptes) {
    for (const i of inscriptions) {
      i.acomptes = acomptes.filter((a) => a.inscription_id === i.id);
      i.verse = arrondi(i.acomptes.reduce((s, a) => s + Number(a.montant), 0));
      i.reste = i.paye ? 0 : i.montant === null ? null : Math.max(0, arrondi(Number(i.montant) - i.verse));
    }
    return inscriptions;
  }

  // Pose une question et attend la réponse (vrai = oui)
  function demander(titre, texte, oui, non, danger) {
    $("question-titre").textContent = titre;
    $("question-texte").textContent = texte;
    $("question-oui").textContent = oui;
    $("question-oui").className = danger ? "danger" : "principal";
    $("question-non").textContent = non;
    const d = $("question");
    d.returnValue = "";
    d.showModal();
    $("question-non").focus();
    return new Promise((ok) => d.addEventListener("close", () => ok(d.returnValue === "oui"), { once: true }));
  }
  const quitterSansEnregistrer = () =>
    demander("Quitter sans enregistrer ?", "Vos modifications seront perdues.", "Quitter", "Continuer", true);
  $("question-oui").addEventListener("click", () => $("question").close("oui"));
  $("question-non").addEventListener("click", () => $("question").close("non"));

  // Imprime le contenu de #impression ; le titre devient le nom proposé pour le PDF
  const titrePage = document.title;
  function imprimer(titre) {
    document.title = titre;
    window.print();
  }
  window.addEventListener("afterprint", () => { document.title = titrePage; });

  function element(nom, texte, classe) {
    const e = document.createElement(nom);
    if (texte) e.textContent = texte;
    if (classe) e.className = classe;
    return e;
  }

  return { simple, chiffres, euros, arrondi, joindreAcomptes, versTexte, montant, dateFr, aujourdhui, messageErreur, lireTout, demander, quitterSansEnregistrer, imprimer, element };
})();
