"use strict";
// Demandes de paiement : liste des personnes qui doivent encore payer, envoi par e-mail et impression avec code QR
const Demandes = (() => {
  const $ = (id) => document.getElementById(id);
  const { euros, dateFr, element, demander, imprimer } = Outils;
  const PAQUET = 5, RECENT = 3 * 24 * 3600 * 1000;
  let cible = null, dossiers = [], infos = null, tour = 0, occupe = false;
  const s = (n) => n > 1 ? "s" : "";

  async function appeler(corps) {
    const { data, error } = await db.functions.invoke("demandes-paiement", { body: { ...cible.filtre, limite: $("dp-limite").value || null, ...corps } });
    if (!error) return { data };
    let texte = "Le service d'envoi ne répond pas. Vérifiez votre accès à internet, puis réessayez.";
    try { texte = (await error.context.json()).erreur ?? texte; } catch { /* pas de réponse lisible */ }
    return { erreur: texte };
  }

  // cible : { titre, filtre: { evenement_id } ou {}, seul: (dossier) => vrai si c'est la personne choisie, apres }
  async function ouvrir(c) {
    cible = c; dossiers = []; infos = null;
    $("dp-titre").textContent = c.titre;
    $("dp-limite").value = "";
    $("dp-liste").replaceChildren();
    for (const id of ["dp-erreur", "dp-info"]) $(id).textContent = "";
    $("dp-dialogue").showModal();
    await charger();
  }

  async function charger(garder) {
    const ceTour = ++tour, coches = garder && new Set(choisis().map((d) => d.id));
    verrouiller(true);
    $("dp-erreur").textContent = "";
    $("dp-resume").textContent = "Préparation des demandes…";
    const { data, erreur } = await appeler({ action: "preparer" });
    if (ceTour !== tour || !$("dp-dialogue").open) return;
    verrouiller(false);
    if (erreur) { $("dp-resume").textContent = ""; $("dp-erreur").textContent = erreur; actualiser(); return; }
    infos = data;
    dossiers = data.dossiers.filter((d) => !cible.seul || cible.seul(d));
    $("dp-pret").hidden = data.pret;
    $("dp-liste").replaceChildren(...dossiers.map((d) => ligne(d, coches ? coches.has(d.id) : cible.seul || !(d.dernier_envoi && Date.now() - Date.parse(d.dernier_envoi) < RECENT))));
    actualiser();
  }

  function ligne(d, coche) {
    const li = element("li"), lab = element("label"), k = element("input"), t = element("span");
    k.type = "checkbox"; k.value = d.id; k.checked = coche && d.montant !== null; k.disabled = d.montant === null;
    t.append(element("strong", `${d.nom} : ${d.montant === null ? "prix pas encore fixé" : euros(d.montant)}`),
      element("span", d.montant === null ? "Indiquez d'abord le prix : bouton « Modifier » de l'événement, puis « Tarifs »." : `${d.communication}${d.fiche ? ` · ${d.email}` : ""}`),
      element("span", d.dernier_envoi ? `Dernier e-mail le ${dateFr(d.dernier_envoi.slice(0, 10))} (${d.nb_envois} envoi${s(d.nb_envois)})` : "Pas encore d'e-mail envoyé"));
    lab.append(k, t); li.append(lab);
    if (!d.fiche) {
      const e = element("input");
      e.type = "email"; e.placeholder = "Pas d'adresse : écrivez-la ici, ou imprimez"; e.maxLength = 200; e.autocomplete = "off"; e.value = d.email ?? "";
      e.setAttribute("aria-label", `Adresse e-mail de ${d.nom}`);
      li.append(e);
    }
    if (d.texte) {
      const v = element("details");
      v.append(element("summary", "Voir l'e-mail"), element("p", `Objet : ${d.sujet}`), element("p", d.texte, "lignes"));
      li.append(v);
    }
    li.dataset.id = d.id;
    return li;
  }

  const rangee = (d) => $("dp-liste").querySelector(`li[data-id="${d.id}"]`);
  const choisis = () => dossiers.filter((d) => rangee(d)?.querySelector("input[type=checkbox]").checked);
  const adresse = (d) => d.fiche ? d.email : rangee(d).querySelector("input[type=email]").value.trim();
  const avecAdresse = () => choisis().filter((d) => adresse(d));

  function verrouiller(oui) {
    occupe = oui;
    for (const b of $("dp-form").querySelectorAll("button, input")) if (!(b.type === "checkbox" && !oui && dossiers.find((d) => String(d.id) === b.value)?.montant === null)) b.disabled = oui;
  }

  function actualiser() {
    if (occupe) return;
    const c = choisis(), a = avecAdresse(), sans = c.length - a.length;
    $("dp-resume").textContent = !infos ? "" : !dossiers.length ? "Il n'y a plus rien à payer." : `${c.length} personne${s(c.length)} cochée${s(c.length)} sur ${dossiers.length}, pour ${euros(c.reduce((x, d) => x + d.montant, 0))}.${sans ? ` ${sans} sans adresse e-mail : imprimez leur demande.` : ""}`;
    $("dp-envoyer").textContent = `Envoyer ${a.length} e-mail${s(a.length)}`;
    $("dp-envoyer").disabled = !infos?.pret || !a.length;
    $("dp-essai").disabled = !infos?.pret || !c.length;
    $("dp-imprimer").disabled = !c.length;
    $("dp-imprimer").textContent = `Imprimer ${c.length} demande${s(c.length)}`;
    $("dp-tout").hidden = dossiers.length < 2;
    $("dp-tout").textContent = c.length ? "Tout décocher" : "Tout cocher";
  }

  async function essayer() {
    const d = choisis()[0];
    verrouiller(true);
    $("dp-erreur").textContent = ""; $("dp-info").textContent = "Envoi de l'essai…";
    const { data, erreur } = await appeler({ action: "envoyer", ids: [d.id], essai: true });
    verrouiller(false); actualiser();
    const r = data?.resultats[0];
    $("dp-info").textContent = r?.ok ? `Essai envoyé à votre adresse (${infos.compte}). ${d.nom} n'a rien reçu.` : "";
    $("dp-erreur").textContent = erreur ?? r?.erreur ?? "";
  }

  async function envoyer() {
    const l = avecAdresse(), mauvaise = l.find((d) => !d.fiche && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adresse(d)));
    $("dp-erreur").textContent = $("dp-info").textContent = "";
    if (mauvaise) { $("dp-erreur").textContent = `L'adresse e-mail de ${mauvaise.nom} n'est pas correcte.`; rangee(mauvaise).querySelector("input[type=email]").focus(); return; }
    const total = euros(l.reduce((x, d) => x + d.montant, 0));
    if (!(await demander(`Envoyer ${l.length} e-mail${s(l.length)} ?`, `${l.length === 1 ? `${l[0].nom} (${adresse(l[0])}) recevra` : `${l.length} personnes recevront`} une demande de paiement au nom du club, pour ${total} au total. Un e-mail envoyé ne peut pas être repris.`, "Envoyer", "Revenir"))) return;
    if (!$("dp-dialogue").open) return;
    verrouiller(true);
    let envoyes = 0, erreur = "";
    const rates = [];
    for (let i = 0; i < l.length && !erreur; i += PAQUET) {
      $("dp-info").textContent = `Envoi en cours : ${i} sur ${l.length}. Gardez cette page ouverte.`;
      const g = l.slice(i, i + PAQUET), r = await appeler({ action: "envoyer", ids: g.map((d) => d.id), emails: Object.fromEntries(g.filter((d) => !d.fiche).map((d) => [d.id, adresse(d)])) });
      if (!$("dp-dialogue").open) return;
      if (r.erreur) { erreur = r.erreur; break; }
      for (const x of r.data.resultats) if (x.ok) envoyes++; else rates.push(`${l.find((d) => d.id === x.id).nom} : ${x.erreur}`);
    }
    await charger();
    $("dp-info").textContent = `${envoyes} e-mail${s(envoyes)} envoyé${s(envoyes)}.`;
    $("dp-erreur").textContent = [erreur && `${erreur} L'envoi s'est arrêté : les dates affichées montrent qui a déjà reçu l'e-mail.`, rates.length && `Pas envoyé – ${rates.join(" ; ")}`].filter(Boolean).join(" ");
  }

  // Code QR dessiné en SVG
  function dessinerQr(texte) {
    const q = qrcode(0, "M"), NS = "http://www.w3.org/2000/svg", svg = document.createElementNS(NS, "svg"), p = document.createElementNS(NS, "path");
    q.addData(texte, "Byte"); q.make();
    const n = q.getModuleCount();
    let trace = "";
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) trace += `M${x + 4} ${y + 4}h1v1h-1z`;
    svg.setAttribute("viewBox", `0 0 ${n + 8} ${n + 8}`); svg.setAttribute("class", "qr"); svg.setAttribute("shape-rendering", "crispEdges");
    p.setAttribute("d", trace); svg.append(p);
    return svg;
  }

  function imprimerDemandes() {
    const r = infos.reglages, limite = $("dp-limite").value;
    $("impression").replaceChildren(...choisis().map((d) => {
      const p = element("section", "", "page liste-ev a4 demande"), h = element("header");
      h.append(element("h1", "La Roue Houdinoise"), element("p", "Demande de paiement"));
      p.append(h, element("p", d.nom, "destinataire"), element("p", d.date ? `${d.objet} du ${dateFr(d.date)}` : d.objet),
        Listes.tableau([["Détail", 78], ["Montant", 22, "droite"]], [...d.lignes.map((l) => ({ cellules: [l.texte, euros(l.montant)] })), { cellules: ["Total à payer", euros(d.montant)], classe: "gras" }]),
        limite ? element("p", `À payer avant le ${dateFr(limite)}`, "destinataire") : "",
        element("p", "Scannez ce code avec l'application de votre banque : le virement se remplit tout seul."), dessinerQr(d.epc),
        element("p", "Ou faites un virement avec ces données :"),
        Listes.tableau([["Compte", 32], ["Bénéficiaire", 32], ["Montant", 14], ["Communication", 22]], [{ cellules: [r.iban.replace(/(.{4})(?=.)/g, "$1 "), r.beneficiaire, euros(d.montant), d.communication], classe: "gras" }]),
        element("p", "Merci d'indiquer exactement cette communication."));
      return p;
    }));
    imprimer(`Demandes de paiement - ${cible.titre}`);
  }

  function fermer() { if (occupe) return; tour++; $("dp-dialogue").close(); cible?.apres?.(); }

  $("dp-form").addEventListener("submit", (e) => e.preventDefault());
  $("dp-form").addEventListener("input", (e) => { if (e.target.id !== "dp-limite") actualiser(); });
  $("dp-limite").addEventListener("change", () => charger(true));
  $("dp-tout").addEventListener("click", () => { const oui = !choisis().length; for (const c of $("dp-liste").querySelectorAll("input[type=checkbox]")) c.checked = oui && !c.disabled; actualiser(); });
  $("dp-essai").addEventListener("click", essayer);
  $("dp-envoyer").addEventListener("click", envoyer);
  $("dp-imprimer").addEventListener("click", imprimerDemandes);
  $("dp-fermer").addEventListener("click", fermer);
  $("dp-dialogue").addEventListener("cancel", (e) => { e.preventDefault(); fermer(); });

  // Communication des cotisations : année et numéro de fiche
  const codeCotisation = (annee, id) => `COTIS-${annee}-${String(id).padStart(4, "0")}`;
  // Virement sans montant : le membre le tape lui-même
  const qrSansMontant = (r, communication) => dessinerQr(["BCD", "002", "1", "SCT", "", r.beneficiaire, r.iban, "", "", "", communication].join("\n"));

  return {
    ouvrir, codeCotisation, qrSansMontant,
    vider: () => { tour++; occupe = false; cible = infos = null; dossiers = []; $("dp-liste").replaceChildren(); $("dp-form").reset(); for (const id of ["dp-titre", "dp-resume", "dp-info", "dp-erreur"]) $(id).textContent = ""; if ($("dp-dialogue").open) $("dp-dialogue").close(); },
  };
})();
