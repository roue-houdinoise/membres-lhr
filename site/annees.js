"use strict";
// Tarifs de chaque année et renouvellement des membres d'une année à l'autre
const Annees = (() => {
  const $ = (id) => document.getElementById(id);
  const { euros, montant, versTexte, element, messageErreur, quitterSansEnregistrer } = Outils;
  const formT = $("tarifs-form"), formR = $("renouv-form");
  let tarifs = [], contexte = null, departT = "";

  // Tarif de l'année, sinon le dernier connu avant elle, sinon le premier connu
  function tarif(annee) {
    const tries = [...tarifs].sort((a, b) => b.annee - a.annee);
    const t = tries.find((x) => x.annee <= annee) ?? tries.at(-1);
    return t ? { annee: t.annee, cycliste: Number(t.cycliste), sympathisant: Number(t.sympathisant) } : { annee: null, cycliste: 40, sympathisant: 15 };
  }

  // --- Tarifs ---
  const lireT = () => JSON.stringify([formT.elements.cycliste.value, formT.elements.sympathisant.value]);

  function ouvrirTarifs(annee, apres) {
    const t = tarif(annee);
    contexte = { annee, apres };
    formT.elements.cycliste.value = versTexte(t.cycliste);
    formT.elements.sympathisant.value = versTexte(t.sympathisant);
    $("tarifs-titre").textContent = `Tarifs ${annee}`;
    $("tarifs-aide").textContent = (t.annee !== null && t.annee !== annee ? `Montants repris de ${t.annee}. ` : "") +
      "Un changement ne modifie pas les affiliations déjà enregistrées.";
    $("tarifs-erreur").textContent = "";
    departT = lireT();
    $("tarifs").showModal();
  }

  async function quitterTarifs() {
    if (lireT() !== departT && !(await quitterSansEnregistrer())) return;
    $("tarifs").close();
  }

  async function enregistrerTarifs(e) {
    e.preventDefault();
    if ($("tarifs-enregistrer").disabled) return;
    const { annee, apres } = contexte, v = { annee };
    for (const c of ["cycliste", "sympathisant"]) {
      v[c] = montant(formT.elements[c].value);
      if (v[c] === null || Number.isNaN(v[c])) {
        $("tarifs-erreur").textContent = `Le montant ${c} n'est pas valide. Exemple : 40 ou 40,50.`;
        formT.elements[c].focus();
        return;
      }
    }
    $("tarifs-erreur").textContent = "";
    $("tarifs-enregistrer").disabled = $("tarifs-annuler").disabled = true;
    const { error } = await db.from("tarifs").upsert(v);
    $("tarifs-enregistrer").disabled = $("tarifs-annuler").disabled = false;
    if (!$("tarifs").open) return;
    if (error) { $("tarifs-erreur").textContent = messageErreur(error); return; }
    $("tarifs").close();
    apres(`Tarifs ${annee} enregistrés.`);
  }

  // --- Renouvellement ---
  const cases = () => [...$("renouv-liste").querySelectorAll("input")];

  // candidats : [{ membre, avant }], avant = affiliation de l'année précédente
  function ouvrirRenouvellement(annee, candidats, apres) {
    contexte = { annee, candidats, apres };
    $("renouv-titre").textContent = `Renouveler pour ${annee}`;
    $("renouv-aide").textContent = `Membres affiliés en ${annee - 1} et pas encore en ${annee}. Décochez ceux qui ne continuent pas.`;
    $("renouv-liste").replaceChildren(...candidats.map(({ membre, avant }, i) => {
      const li = element("li"), label = element("label"), c = element("input"), texte = element("span");
      c.type = "checkbox"; c.checked = true; c.value = i;
      texte.append(element("strong", `${membre.nom} ${membre.prenom}`),
        element("span", `${Affiliations.TYPES[avant.type]} · ${Affiliations.STATUTS[avant.statut]}`));
      label.append(c, texte);
      li.append(label);
      return li;
    }));
    $("renouv-erreur").textContent = "";
    compter();
    $("renouvellement").showModal();
    $("renouvellement").scrollTop = 0;
  }

  const choisis = () => cases().filter((c) => c.checked).map((c) => contexte.candidats[c.value]);

  function compter() {
    const { annee } = contexte, t = tarif(annee), liste = choisis(), n = liste.length;
    const nb = (type) => liste.filter((x) => x.avant.type === type).length;
    const partie = (type, un, plusieurs) => nb(type) ? `${nb(type)} ${nb(type) > 1 ? plusieurs : un} à ${euros(t[type])}` : "";
    $("renouv-resume").textContent = n
      ? [partie("cycliste", "cycliste", "cyclistes"), partie("sympathisant", "sympathisant", "sympathisants")].filter(Boolean).join(", ") + ". Sans équipement, à payer."
      : "Aucun membre coché.";
    $("renouv-valider").textContent = n > 1 ? `Renouveler ${n} membres` : `Renouveler ${n} membre`;
    $("renouv-valider").disabled = !n;
    $("renouv-tout").textContent = n === contexte.candidats.length ? "Tout décocher" : "Tout cocher";
  }

  async function renouveler(e) {
    e.preventDefault();
    if ($("renouv-valider").disabled) return;
    const { annee, apres } = contexte, t = tarif(annee);
    const lignes = choisis().map(({ membre, avant }) => ({
      membre_id: membre.id, annee, type: avant.type, statut: avant.statut, cotisation: t[avant.type] }));
    const boutons = ["renouv-valider", "renouv-annuler", "renouv-tout"];
    $("renouv-erreur").textContent = "";
    for (const id of boutons) $(id).disabled = true;
    // Tout est enregistré d'un coup ; un membre déjà affilié entre-temps n'est pas modifié
    const { data, error } = await db.from("affiliations")
      .upsert(lignes, { onConflict: "membre_id,annee", ignoreDuplicates: true }).select("id");
    for (const id of boutons) $(id).disabled = false;
    if (!$("renouvellement").open) return;
    if (error) { $("renouv-erreur").textContent = messageErreur(error); return; }
    $("renouvellement").close();
    apres(!data.length ? `Ces membres étaient déjà affiliés pour ${annee}.` : data.length > 1 ? `${data.length} membres renouvelés pour ${annee}.` : `${data.length} membre renouvelé pour ${annee}.`);
  }

  async function quitterRenouvellement() {
    if (cases().some((c) => !c.checked) && !(await quitterSansEnregistrer())) return;
    $("renouvellement").close();
  }

  formT.addEventListener("submit", enregistrerTarifs);
  $("tarifs-annuler").addEventListener("click", quitterTarifs);
  $("tarifs").addEventListener("cancel", (e) => { e.preventDefault(); if (!$("tarifs-annuler").disabled) quitterTarifs(); });
  formR.addEventListener("submit", renouveler);
  $("renouv-liste").addEventListener("change", compter);
  $("renouv-tout").addEventListener("click", () => {
    const cocher = cases().some((c) => !c.checked);
    for (const c of cases()) c.checked = cocher;
    compter();
  });
  $("renouv-annuler").addEventListener("click", quitterRenouvellement);
  $("renouvellement").addEventListener("cancel", (e) => { e.preventDefault(); if (!$("renouv-annuler").disabled) quitterRenouvellement(); });

  return {
    tarif, ouvrirTarifs, ouvrirRenouvellement,
    definir: (liste) => { tarifs = liste; },
    vider: () => {
      tarifs = []; contexte = null; formT.reset(); $("renouv-liste").replaceChildren();
      for (const id of ["tarifs", "renouvellement"]) if ($(id).open) $(id).close();
    },
  };
})();
