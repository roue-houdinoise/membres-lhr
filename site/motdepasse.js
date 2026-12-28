"use strict";
// Changement de son propre mot de passe
const MotDePasse = (() => {
  const $ = (id) => document.getElementById(id);
  const form = $("mdp-form"), ch = form.elements;
  const MINIMUM = 12;

  function afficherTexte() {
    for (const c of ["ancien", "nouveau", "repete"]) ch[c].type = $("mdp-voir").checked ? "text" : "password";
  }

  function ouvrir() {
    form.reset();
    afficherTexte();
    ch.compte.value = $("qui").textContent;
    $("mdp-info").textContent = "";
    $("mdp-erreur").textContent = "";
    $("mdp").showModal();
  }

  function fermer() {
    form.reset();
    afficherTexte();
    if ($("mdp").open) $("mdp").close();
  }

  function message(e) {
    if (e.code === "same_password") return "Le nouveau mot de passe doit être différent de l'ancien.";
    if (e.code === "weak_password") return "Ce mot de passe est trop simple. Choisissez-en un autre.";
    if (e.status === 429) return "Trop d'essais. Attendez quelques minutes, puis réessayez.";
    return "Le changement a échoué. Votre mot de passe actuel reste valable. Vérifiez votre accès à internet, puis réessayez.";
  }

  function occupe(oui) { $("mdp-enregistrer").disabled = $("mdp-annuler").disabled = oui; }

  async function enregistrer(e) {
    e.preventDefault();
    if ($("mdp-enregistrer").disabled) return;
    const erreur = (c, texte) => { $("mdp-erreur").textContent = texte; ch[c].focus(); };
    const ancien = ch.ancien.value, nouveau = ch.nouveau.value;
    if (!ancien) return erreur("ancien", "Indiquez votre mot de passe actuel.");
    if (nouveau.length < MINIMUM) return erreur("nouveau", `Le nouveau mot de passe doit avoir au moins ${MINIMUM} caractères.`);
    if (nouveau === ancien) return erreur("nouveau", "Le nouveau mot de passe doit être différent de l'ancien.");
    if (nouveau !== ch.repete.value) return erreur("repete", "Les deux nouveaux mots de passe ne sont pas identiques.");
    $("mdp-erreur").textContent = "";
    occupe(true);
    try {
      // On vérifie d'abord l'ancien : un téléphone laissé ouvert ne suffit pas pour changer le mot de passe
      const { error: refus } = await db.auth.signInWithPassword({ email: ch.compte.value, password: ancien });
      if (!$("mdp").open) return;
      if (refus) return refus.code === "invalid_credentials"
        ? erreur("ancien", "Le mot de passe actuel n'est pas correct.") : erreur("ancien", message(refus));
      const { error } = await db.auth.updateUser({ password: nouveau, current_password: ancien });
      if (error) return erreur("nouveau", message(error));
      // Les autres appareils devront se reconnecter avec le nouveau mot de passe
      await db.auth.signOut({ scope: "others" });
      fermer();
      $("mdp-info").textContent = "Votre mot de passe est changé.";
    } finally {
      occupe(false);
    }
  }

  form.addEventListener("submit", enregistrer);
  $("mdp-voir").addEventListener("change", afficherTexte);
  $("changer-mdp").addEventListener("click", ouvrir);
  $("mdp-annuler").addEventListener("click", fermer);
  $("mdp").addEventListener("cancel", (e) => { e.preventDefault(); if (!$("mdp-annuler").disabled) fermer(); });

  return { vider: () => { fermer(); $("mdp-info").textContent = ""; } };
})();
