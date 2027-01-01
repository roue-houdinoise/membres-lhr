// Prépare et envoie les demandes de paiement par e-mail.
// Tout est lu et écrit avec les droits de la personne connectée : un compte non autorisé ne voit rien et n'envoie rien.
// Seul secret : MAIL_MOT_DE_PASSE (mot de passe d'application de la messagerie), à placer dans Supabase, jamais dans le code.
import { createClient } from "npm:@supabase/supabase-js@2.121.0";
import nodemailer from "npm:nodemailer@6.10.1";
import qrcode from "npm:qrcode-generator@2.0.4";
import { communication, dossiersEquipement, dossiersEvenement, emailValide, epc, html, sujet, texte } from "./modele.js";

const ORIGINE = /^https:\/\/(deploy-preview-\d+--)?membres-roue-houdinoise\.netlify\.app$/;
const PAR_APPEL = 5;           // l'application envoie par petits paquets
const DELAI_DOUBLON = 10 * 60; // secondes

class Erreur extends Error { constructor(public statut: number, message: string) { super(message); } }

Deno.serve(async (req: Request) => {
  const origine = req.headers.get("origin") ?? "";
  const entetes = {
    ...(ORIGINE.test(origine) ? { "Access-Control-Allow-Origin": origine } : {}), "Vary": "Origin", "Content-Type": "application/json",
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info, x-supabase-api-version", "Access-Control-Allow-Methods": "POST, OPTIONS",
  };
  if (req.method === "OPTIONS") return new Response("ok", { headers: entetes });
  try {
    if (req.method !== "POST") throw new Erreur(405, "Méthode refusée.");
    return new Response(JSON.stringify(await traiter(req)), { headers: entetes });
  } catch (e) {
    if (!(e instanceof Erreur)) console.error(e instanceof Error ? e.message : e);
    return new Response(JSON.stringify({ erreur: e instanceof Erreur ? e.message : "Le service d'envoi a rencontré un problème. Réessayez dans quelques minutes." }), { status: e instanceof Erreur ? e.statut : 500, headers: entetes });
  }
});

async function traiter(req: Request) {
  const jeton = (req.headers.get("authorization") ?? "").replace(/^Bearer /i, "");
  const cle = req.headers.get("apikey") ?? Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  if (!jeton || !cle) throw new Erreur(401, "Reconnectez-vous.");
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, cle, { global: { headers: { Authorization: `Bearer ${jeton}` } }, auth: { persistSession: false, autoRefreshToken: false } });
  const { data: compte, error } = await sb.auth.getUser(jeton);
  if (error || !compte.user?.email) throw new Erreur(401, "Reconnectez-vous.");
  const lire = async (q: PromiseLike<{ data: any; error: any }>) => { const r = await q; if (r.error) throw new Error(r.error.message); return r.data; };
  // deno-lint-ignore no-explicit-any
  const tout = async (requete: () => any) => { const l: any[] = []; for (;;) { const p = await lire(requete().order("id").range(l.length, l.length + 999)); l.push(...p); if (p.length < 1000) return l; } };
  if (!(await lire(sb.from("responsables").select("email").limit(1))).length) throw new Erreur(403, "Ce compte ne fait pas partie des responsables autorisés.");

  const demande = await req.json().catch(() => ({}));
  const limite = /^\d{4}-\d{2}-\d{2}$/.test(demande.limite ?? "") ? demande.limite : null;
  const reglages = Object.fromEntries((await lire(sb.from("reglages").select("cle, contenu"))).map((r: any) => [r.cle, r.contenu]));

  // Les montants sont toujours recalculés ici, à partir de la base
  const membres = await tout(() => sb.from("membres").select("id, nom, prenom, email"));
  let dossiers: any[];
  if (demande.evenement_id) {
    const [ev] = await lire(sb.from("evenements").select("*").eq("id", Number(demande.evenement_id)));
    if (!ev) throw new Erreur(404, "Cet événement n'existe plus.");
    dossiers = dossiersEvenement(ev, await tout(() => sb.from("inscriptions").select("*").eq("evenement_id", ev.id)), membres, await tout(() => sb.from("acomptes").select("id, inscription_id, montant")));
  } else dossiers = dossiersEquipement(await tout(() => sb.from("commandes").select("*")), membres);

  // Chaque dossier reçoit un numéro, une fois pour toutes
  const colonne = demande.evenement_id ? "reservation" : "membre_id";
  let connus = await tout(() => sb.from("demandes").select("*").not(colonne, "is", null));
  const nouveaux = dossiers.filter((d) => !connus.some((c) => c[colonne] === d[colonne])).map((d) => ({ [colonne]: d[colonne] }));
  if (nouveaux.length) {
    await lire(sb.from("demandes").upsert(nouveaux, { onConflict: colonne, ignoreDuplicates: true }).select("id"));
    connus = await tout(() => sb.from("demandes").select("*").not(colonne, "is", null));
  }
  dossiers = dossiers.map((d) => {
    const c = connus.find((x) => x[colonne] === d[colonne]);
    return { ...d, id: c.id, fiche: emailValide(d.email), email: (emailValide(d.email) ? d.email : c.email)?.trim() ?? null, communication: communication(d.type, c.id), dernier_envoi: c.dernier_envoi, dernier_montant: c.dernier_montant, nb_envois: c.nb_envois };
  });
  const secret = Deno.env.get("MAIL_MOT_DE_PASSE");

  if (demande.action === "preparer") {
    return {
      pret: !!secret, compte: compte.user.email, reglages: { iban: reglages.iban, beneficiaire: reglages.beneficiaire },
      dossiers: dossiers.sort((a, b) => a.tri.localeCompare(b.tri, "fr")).map((d) => ({ ...d, ...(d.montant === null ? {} : { epc: epc(d, reglages), sujet: sujet(d), texte: texte(d, reglages, limite) }) })),
    };
  }
  if (demande.action !== "envoyer") throw new Erreur(400, "Demande inconnue.");
  if (!secret) throw new Erreur(503, "L'envoi d'e-mails n'est pas encore activé.");

  const ids: number[] = Array.isArray(demande.ids) ? demande.ids.map(Number) : [], essai = demande.essai === true;
  if (!ids.length || ids.length > (essai ? 1 : PAR_APPEL)) throw new Erreur(400, "Demande incorrecte.");
  const facteur = nodemailer.createTransport({
    host: Deno.env.get("MAIL_SERVEUR") ?? "smtp.mail.yahoo.com", port: 465, secure: true, pool: true, maxConnections: 1,
    auth: { user: reglages.expediteur, pass: secret.replace(/\s/g, "") }, connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 30000,
  });
  const resultats = [];
  try {
    for (const id of ids) {
      const d = dossiers.find((x) => x.id === id);
      const dejaSaisi = demande.emails?.[id];
      const adresse = essai ? compte.user.email : d?.fiche ? d.email : (dejaSaisi ?? d?.email ?? "").trim();
      const refus = !d ? "Plus rien à payer." : !d.montant ? "Prix pas encore fixé." : !emailValide(adresse) ? "Adresse e-mail incorrecte."
        : !essai && d.dernier_envoi && Date.now() - Date.parse(d.dernier_envoi) < DELAI_DOUBLON * 1000 ? "Déjà envoyé il y a quelques minutes." : null;
      if (refus) { resultats.push({ id, ok: false, erreur: refus }); continue; }
      const qr = qrcode(0, "M");
      qr.addData(epc(d, reglages), "Byte");
      qr.make();
      try {
        await facteur.sendMail({
          from: { name: "La Roue Houdinoise", address: reglages.expediteur }, to: adresse, subject: (essai ? "[Essai] " : "") + sujet(d), text: texte(d, reglages, limite), html: html(d, reglages, limite),
          attachments: [{ filename: "code-qr.gif", content: qr.createDataURL(6, 24).split(",")[1], encoding: "base64", contentType: "image/gif", cid: "qr", contentDisposition: "inline" }],
        });
      } catch (e) {
        const code = (e as { code?: string }).code;
        console.error("envoi", id, code, (e as { responseCode?: number }).responseCode);
        // Connexion refusée : inutile d'essayer les suivants
        if (code === "EAUTH") throw new Erreur(502, "La messagerie du club refuse la connexion. Vérifiez le mot de passe d'application dans Supabase.");
        if (code === "ETIMEDOUT" || code === "ECONNECTION" || code === "ESOCKET" || code === "EDNS") throw new Erreur(502, "La messagerie du club ne répond pas. Réessayez plus tard.");
        resultats.push({ id, ok: false, erreur: "Refusé par la messagerie." });
        continue;
      }
      if (!essai) {
        const { error: e } = await sb.from("demandes").update({ dernier_envoi: new Date().toISOString(), dernier_montant: d.montant, nb_envois: d.nb_envois + 1, ...(d.fiche ? {} : { email: adresse }) }).eq("id", id);
        if (e) console.error("suivi", id, e.message);
      }
      resultats.push({ id, ok: true });
    }
  } finally { facteur.close(); }
  return { resultats };
}
