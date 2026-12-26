"use strict";
// Liste et fiches des membres
const Membres = (() => {
  const $ = (id) => document.getElementById(id);
  const CHAMPS = ["nom", "prenom", "date_naissance", "lieu_naissance", "sexe", "gsm", "telephone", "email", "rue",
    "numero", "boite", "code_postal", "localite", "date_adhesion", "groupe", "contact_urgence", "remarques"];
  const form = $("formulaire");
  let membres = [], ouvert = null, depart = "", tour = 0;

  const simple = (t) => String(t ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
  const chiffres = (t) => String(t ?? "").replace(/\D/g, "");
  const nomComplet = (m) => m.nom + " " + m.prenom;
  const ordre = new Intl.Collator("fr", { sensitivity: "base" });

  function messageErreur(e) {
    if (e.code === "42501" || e.code === "PGRST301" || e.code === "PGRST303")
      return "Votre accès a expiré ou n'est plus autorisé. Déconnectez-vous, puis reconnectez-vous.";
    return "L'opération a échoué. Vérifiez votre accès à internet, puis réessayez.";
  }

  async function charger() {
    const ceTour = ++tour;
    if (!membres.length && !$("info").textContent) $("info").textContent = "Chargement des membres…";
    const { data, error } = await db.from("membres").select("*").limit(1000);
    if (ceTour !== tour) return;
    if (error) { $("info").textContent = messageErreur(error); return; }
    if ($("info").textContent.startsWith("Chargement")) $("info").textContent = "";
    membres = data.sort((a, b) => ordre.compare(a.nom, b.nom) || ordre.compare(a.prenom, b.prenom));
    dessiner();
  }

  function vider() {
    tour++;
    membres = []; ouvert = null;
    form.reset();
    $("recherche").value = ""; $("info").textContent = "";
    if ($("question").open) $("question").close();
    if ($("fiche").open) $("fiche").close();
    dessiner();
  }

  function trouver() {
    const mots = simple($("recherche").value).split(" ").filter(Boolean);
    const numero = chiffres($("recherche").value);
    const estNumero = numero.length >= 3 && !/[a-z@]/i.test($("recherche").value);
    return membres.filter((m) => {
      if (estNumero && [m.gsm, m.telephone].some((t) => chiffres(t).includes(numero))) return true;
      const texte = simple([m.nom, m.prenom, m.email, m.gsm, m.telephone].join(" "));
      return mots.every((mot) => texte.includes(mot));
    });
  }

  function dessiner() {
    const vus = trouver();
    $("nombre").textContent = vus.length === membres.length ? `(${membres.length})` : `(${vus.length} sur ${membres.length})`;
    $("liste").replaceChildren(...vus.map((m) => {
      const li = document.createElement("li"), bouton = document.createElement("button");
      bouton.type = "button";
      const nom = document.createElement("strong"), detail = document.createElement("span");
      nom.textContent = nomComplet(m);
      detail.textContent = [m.gsm || m.telephone, m.localite, m.groupe && `Groupe ${m.groupe}`].filter(Boolean).join(" · ");
      bouton.append(nom, detail);
      bouton.addEventListener("click", () => ouvrir(m));
      li.append(bouton);
      return li;
    }));
    $("vide").hidden = vus.length > 0;
    $("vide").textContent = membres.length ? "Aucun membre ne correspond à cette recherche." : "Aucun membre pour l'instant.";
  }

  function lire() {
    const v = {};
    for (const c of CHAMPS) v[c] = form.elements[c].value.trim() || null;
    if (v.groupe) v.groupe = Number(v.groupe);
    v.fbc = form.elements.fbc.checked;
    return v;
  }

  function ouvrir(m) {
    ouvert = m;
    form.reset();
    if (m) {
      for (const c of CHAMPS) form.elements[c].value = m[c] ?? "";
      form.elements.fbc.checked = m.fbc;
    }
    depart = JSON.stringify(lire());
    $("fiche-titre").textContent = m ? nomComplet(m) : "Nouveau membre";
    $("supprimer").hidden = !m;
    $("fiche-erreur").textContent = ""; $("info").textContent = "";
    $("fiche").showModal();
    $("fiche").scrollTop = 0;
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

  async function quitter() {
    if (JSON.stringify(lire()) !== depart &&
      !(await demander("Quitter sans enregistrer ?", "Vos modifications seront perdues.", "Quitter", "Continuer la fiche", true))) return;
    $("fiche").close();
  }

  function verifier() {
    const erreur = (c, texte) => { $("fiche-erreur").textContent = texte; form.elements[c].focus(); return false; };
    const v = lire();
    if (!v.nom) return erreur("nom", "Indiquez le nom.");
    if (!v.prenom) return erreur("prenom", "Indiquez le prénom.");
    for (const [c, l] of [["date_naissance", "de naissance"], ["date_adhesion", "d'adhésion"]])
      if (!form.elements[c].validity.valid) return erreur(c, `La date ${l} n'est pas valide.`);
    const aujourdhui = new Date().toLocaleDateString("sv-SE");
    if (v.date_naissance > aujourdhui) return erreur("date_naissance", "La date de naissance est dans le futur.");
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
    charger();
  }

  async function supprimer() {
    const m = ouvert;
    if (!(await demander(`Supprimer ${nomComplet(m)} ?`, "La fiche sera effacée définitivement. Cette action ne peut pas être annulée.",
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
  $("question-oui").addEventListener("click", () => $("question").close("oui"));
  $("question-non").addEventListener("click", () => $("question").close("non"));
  $("ajouter").addEventListener("click", () => ouvrir(null));
  $("recherche").addEventListener("input", dessiner);

  return { charger, vider };
})();
