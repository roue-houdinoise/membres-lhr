"use strict";
const $ = (id) => document.getElementById(id);
const db = window.supabase.createClient(window.CONFIG.url, window.CONFIG.cle);

function montrer(ecran) {
  for (const id of ["chargement", "connexion", "refus", "accueil"]) $(id).hidden = id !== ecran;
}

function refuser(titre, texte, reessayer) {
  $("refus-titre").textContent = titre;
  $("refus-texte").textContent = texte;
  $("reessayer").hidden = !reessayer;
  montrer("refus");
}

function messageConnexion(erreur) {
  if (erreur.code === "invalid_credentials") return "E-mail ou mot de passe incorrect.";
  if (erreur.code === "email_not_confirmed") return "Cette adresse e-mail n'est pas encore confirmée.";
  if (erreur.status === 429) return "Trop d'essais. Attendez quelques minutes, puis réessayez.";
  return "Connexion impossible. Vérifiez votre accès à internet, puis réessayez.";
}

let affiche; // compte affiché actuellement (null = personne)
async function afficher(session) {
  const compte = session?.user.id ?? null;
  affiche = compte;
  $("deconnexion").hidden = !session;
  if (!session) { $("qui").textContent = ""; Membres.vider(); Evenements.vider(); Equipements.vider(); Caisse.vider(); Demandes.vider(); MotDePasse.vider(); montrer("connexion"); return; }

  montrer("chargement");
  // La base ne renvoie des lignes qu'aux responsables autorisés
  const { data, error } = await db.from("responsables").select("email").limit(1);
  if (affiche !== compte) return; // la personne s'est déconnectée entre-temps
  if (error) {
    refuser("Base de données indisponible",
      "Vérifiez votre accès à internet. Si le problème continue, la base est peut-être en pause dans Supabase.", true);
  } else if (!data.length) {
    refuser("Accès refusé", "Ce compte ne fait pas partie des responsables autorisés du club.", false);
  } else {
    $("qui").textContent = session.user.email;
    montrer("accueil");
    Membres.charger();
  }
}

db.auth.onAuthStateChange((_evenement, session) => {
  if (affiche !== undefined && (session?.user.id ?? null) === affiche) return; // simple renouvellement
  setTimeout(() => afficher(session), 0);
});

$("connexion").addEventListener("submit", async (e) => {
  e.preventDefault();
  $("erreur").textContent = "";
  $("valider").disabled = true;
  const { error } = await db.auth.signInWithPassword({ email: $("email").value.trim(), password: $("motdepasse").value });
  $("valider").disabled = false;
  $("motdepasse").value = "";
  if (error) { $("erreur").textContent = messageConnexion(error); $("motdepasse").focus(); }
});

$("deconnexion").addEventListener("click", () => db.auth.signOut({ scope: "local" }));
$("reessayer").addEventListener("click", async () => {
  const { data } = await db.auth.getSession();
  afficher(data.session);
});
