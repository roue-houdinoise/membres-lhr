"use strict";
// Export Excel (.xlsx) de tous les membres, de leurs affiliations et des tarifs : sert de sauvegarde
const Export = (() => {
  const texte = new TextEncoder();
  const xml = (v) => String(v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const colonne = (i) => (i >= 26 ? String.fromCharCode(64 + Math.floor(i / 26)) : "") + String.fromCharCode(65 + (i % 26));
  // Excel compte les jours depuis le 30/12/1899
  const jour = (d) => Date.UTC(...d.split("-").map((n, i) => n - (i === 1))) / 86400000 + 25569;

  // colonnes : [titre, largeur, valeur(ligne), "date" ou "euro"]
  function feuille(colonnes, lignes) {
    const cellule = (v, i, r, genre) => {
      const ref = colonne(i) + r;
      if (v === null || v === undefined || v === "") return "";
      if (genre === "date") return `<c r="${ref}" s="2"><v>${jour(v)}</v></c>`;
      if (typeof v === "number") return `<c r="${ref}"${genre === "euro" ? ' s="3"' : ""}><v>${v}</v></c>`;
      return `<c r="${ref}"${genre === "titre" ? ' s="1"' : ""} t="inlineStr"><is><t xml:space="preserve">${xml(v)}</t></is></c>`;
    };
    const rangees = [colonnes.map((c, i) => cellule(c[0], i, 1, "titre")),
      ...lignes.map((l, n) => colonnes.map((c, i) => cellule(c[2](l), i, n + 2, c[3])))];
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
      `<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>` +
      `<cols>${colonnes.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c[1]}" customWidth="1"/>`).join("")}</cols>` +
      `<sheetData>${rangees.map((r, i) => `<row r="${i + 1}">${r.join("")}</row>`).join("")}</sheetData>` +
      `<autoFilter ref="A1:${colonne(colonnes.length - 1)}${lignes.length + 1}"/></worksheet>`;
  }

  function crc32(octets) {
    let c = ~0;
    for (const o of octets) { c ^= o; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); }
    return ~c >>> 0;
  }

  // Un fichier .xlsx est une archive zip ; ici sans compression
  function zip(fichiers) {
    const morceaux = [], index = [];
    let position = 0;
    const entete = (signature, champs) => {
      const v = new DataView(new ArrayBuffer(4 + champs.reduce((s, [t]) => s + t, 0)));
      v.setUint32(0, signature, true);
      let p = 4;
      for (const [taille, n] of champs) { taille === 2 ? v.setUint16(p, n, true) : v.setUint32(p, n, true); p += taille; }
      return new Uint8Array(v.buffer);
    };
    for (const [nom, contenu] of fichiers) {
      const n = texte.encode(nom), d = texte.encode(contenu), crc = crc32(d);
      const commun = [[2, 20], [2, 0x800], [2, 0], [2, 0], [2, 0x21], [4, crc], [4, d.length], [4, d.length], [2, n.length], [2, 0]];
      const debut = entete(0x04034b50, commun);
      index.push(entete(0x02014b50, [[2, 20], ...commun, [2, 0], [2, 0], [2, 0], [4, 0], [4, position]]), n);
      morceaux.push(debut, n, d);
      position += debut.length + n.length + d.length;
    }
    const taille = index.reduce((s, m) => s + m.length, 0);
    return new Blob([...morceaux, ...index,
      entete(0x06054b50, [[2, 0], [2, 0], [2, fichiers.length], [2, fichiers.length], [4, taille], [4, position], [2, 0]])],
      { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  }

  function classeur(feuilles) {
    const ns = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"', tete = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
    const rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships", pkg = "http://schemas.openxmlformats.org/package/2006";
    const type = "application/vnd.openxmlformats-officedocument.spreadsheetml";
    return zip([
      ["[Content_Types].xml", `${tete}<Types xmlns="${pkg}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${type}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${type}.styles+xml"/>${feuilles.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${type}.worksheet+xml"/>`).join("")}</Types>`],
      ["_rels/.rels", `${tete}<Relationships xmlns="${pkg}/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
      ["xl/workbook.xml", `${tete}<workbook ${ns} xmlns:r="${rel}"><sheets>${feuilles.map(([nom], i) => `<sheet name="${xml(nom)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`],
      ["xl/_rels/workbook.xml.rels", `${tete}<Relationships xmlns="${pkg}/relationships">${feuilles.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${rel}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${feuilles.length + 1}" Type="${rel}/styles" Target="styles.xml"/></Relationships>`],
      ["xl/styles.xml", `${tete}<styleSheet ${ns}><numFmts count="2"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/><numFmt numFmtId="165" formatCode="#,##0.00\\ &quot;€&quot;"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="4"><xf xfId="0"/><xf xfId="0" fontId="1" applyFont="1"/><xf xfId="0" numFmtId="164" applyNumberFormat="1"/><xf xfId="0" numFmtId="165" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`],
      ...feuilles.map(([, contenu], i) => [`xl/worksheets/sheet${i + 1}.xml`, contenu]),
    ]);
  }

  const nombre = (v) => v === null ? null : Number(v);
  const champ = (c) => (l) => l[c];

  // Renvoie le nombre de membres exportés, ou l'erreur
  async function telecharger() {
    const [m, a, t, e, i, l, c, r, k, p, q] = await Promise.all([Outils.lireTout("membres"), Outils.lireTout("affiliations"), Outils.lireTout("tarifs", "annee"),
      Outils.lireTout("evenements"), Outils.lireTout("inscriptions"), Outils.lireTout("lots"), Outils.lireTout("commandes"), Outils.lireTout("articles"), Outils.lireTout("stock_mouvements"), Outils.lireTout("paiements_commandes"), Outils.lireTout("acomptes")]);
    const error = m.error || a.error || t.error || e.error || i.error || l.error || c.error || r.error || k.error || p.error || q.error;
    if (error) return { error };
    Outils.joindreAcomptes(i.data, q.data);
    const ordre = new Intl.Collator("fr", { sensitivity: "base" });
    const membres = m.data.sort((x, y) => ordre.compare(x.nom, y.nom) || ordre.compare(x.prenom, y.prenom));
    const rang = new Map(membres.map((x, i) => [x.id, i]));
    const affiliations = a.data.sort((x, y) => y.annee - x.annee || rang.get(x.membre_id) - rang.get(y.membre_id));
    const de = (l) => membres[rang.get(l.membre_id)];
    const { TYPES, STATUTS } = Affiliations;
    const fichier = classeur([
      ["Membres", feuille([
        ["N°", 6, champ("id")], ["Nom", 24, champ("nom")], ["Prénom", 18, champ("prenom")], ["Date de naissance", 18, champ("date_naissance"), "date"],
        ["Lieu de naissance", 20, champ("lieu_naissance")], ["Sexe", 7, champ("sexe")], ["GSM", 16, champ("gsm")], ["Téléphone", 16, champ("telephone")],
        ["E-mail", 34, champ("email")], ["Rue", 30, champ("rue")], ["Numéro", 9, champ("numero")], ["Boîte", 7, champ("boite")],
        ["Code postal", 12, champ("code_postal")], ["Localité", 22, champ("localite")], ["Date d'adhésion", 16, champ("date_adhesion"), "date"],
        ["Groupe", 9, champ("groupe")], ["Téléphone du contact d'urgence", 30, champ("contact_urgence")], ["Remarques", 40, champ("remarques")],
      ], membres)],
      ["Affiliations", feuille([
        ["Année", 8, champ("annee")], ["N° membre", 11, champ("membre_id")], ["Nom", 24, (l) => de(l)?.nom], ["Prénom", 18, (l) => de(l)?.prenom],
        ["Type", 14, (l) => TYPES[l.type]], ["Statut", 20, (l) => STATUTS[l.statut]], ["Cotisation", 12, (l) => nombre(l.cotisation), "euro"],
        ["Équipement", 30, champ("equipement")], ["Montant équipement", 19, (l) => Number(l.montant_equipement) || null, "euro"],
        ["Inscription payée", 17, (l) => l.paye ? "Oui" : "Non"], ["Date de paiement", 17, champ("date_paiement"), "date"], ["Mode", 10, champ("mode")],
        ["Carte FBC", 11, (l) => l.carte ? "Oui" : "Non"], ["Prix carte", 12, (l) => nombre(l.carte_prix), "euro"],
        ["Carte payée", 14, (l) => !l.carte ? null : l.carte_payee === null ? "Non précisé" : l.carte_payee ? "Oui" : "Non"],
        ["Date paiement carte", 19, champ("carte_date"), "date"], ["Mode carte", 11, champ("carte_mode")],
      ], affiliations)],
      ["Tarifs", feuille([["Année", 8, champ("annee")], ["Cycliste", 12, (l) => nombre(l.cycliste), "euro"],
        ["Sympathisant", 14, (l) => nombre(l.sympathisant), "euro"], ["Carte FBC", 12, (l) => nombre(l.carte), "euro"]], t.data)],
      ["Événements", feuille([["N°", 6, champ("id")], ["Nom", 30, champ("nom")], ["Type", 16, (l) => l.type === "car" ? "Voyage en car" : "Souper"], ["Date", 12, champ("date"), "date"],
        ["Heure", 8, (l) => l.heure?.slice(0, 5)], ["Lieu", 24, champ("lieu")], ["Date limite", 12, champ("date_limite"), "date"], ["Places", 8, champ("places")],
        ["Tarifs", 50, (l) => l.tarifs.map((x) => `${x.nom} : ${x.prix === null ? "à fixer" : x.prix + " €"}`).join(" ; ")], ["Menus", 30, (l) => l.menus.join(" ; ")], ["Informations", 40, champ("infos")]],
      e.data.sort((x, y) => y.date.localeCompare(x.date)))],
      ["Inscriptions", feuille([["N° événement", 13, champ("evenement_id")], ["Événement", 28, (l) => e.data.find((x) => x.id === l.evenement_id)?.nom], ["N° membre", 11, champ("membre_id")],
        ["Nom", 24, champ("nom")], ["Prénom", 18, champ("prenom")], ["Vient avec", 28, (l) => { const g = i.data.filter((x) => x.reservation === l.reservation), p = g.find((x) => x.membre_id) ?? g[0]; return p === l ? null : [p.nom, p.prenom].filter(Boolean).join(" "); }],
        ["Groupe", 9, champ("groupe")], ["Tarif", 26, champ("tarif")], ["Montant", 12, (l) => nombre(l.montant), "euro"], ["Menu", 16, champ("menu")],
        ["Liste d'attente", 14, (l) => l.attente ? "Oui" : "Non"], ["Payé", 9, (l) => l.montant === 0 ? "Gratuit" : l.paye ? "Oui" : "Non"], ["Mode", 10, champ("mode")],
        ["Date de paiement", 17, champ("date_paiement"), "date"], ["Acomptes", 12, (l) => l.verse || null, "euro"], ["Reste à payer", 14, (l) => l.attente ? null : l.reste, "euro"], ["Remarque", 30, champ("remarque")]], i.data)],
      ["Acomptes", feuille([["Date", 12, champ("date_paiement"), "date"], ["Nom", 24, (x) => i.data.find((y) => y.id === x.inscription_id)?.nom], ["Prénom", 18, (x) => i.data.find((y) => y.id === x.inscription_id)?.prenom],
        ["Événement", 28, (x) => e.data.find((y) => y.id === i.data.find((z) => z.id === x.inscription_id)?.evenement_id)?.nom], ["Montant", 12, (x) => nombre(x.montant), "euro"], ["Mode", 10, champ("mode")]], q.data)],
      ["Équipements", feuille([["N° membre", 11, champ("membre_id")], ["Nom", 24, champ("nom")], ["Prénom", 18, champ("prenom")], ["Commandé le", 13, champ("date_commande"), "date"],
        ["Article", 36, champ("article")], ["Taille", 9, champ("taille")], ["Quantité", 10, champ("quantite")], ["Prix unitaire", 13, (x) => nombre(x.prix), "euro"], ["Total", 12, (x) => Number(x.prix) * x.quantite, "euro"],
        ["Provenance", 16, (x) => x.pour_stock ? "Pour le stock" : x.du_stock ? "Stock du club" : "Fournisseur"], ["Échange", 24, (x) => x.taille_rendue ? `Taille ${x.taille_rendue} rendue` : null], ["Lot", 24, (x) => l.data.find((y) => y.id === x.lot_id)?.nom], ["Lot commandé le", 16, (x) => l.data.find((y) => y.id === x.lot_id)?.date_commande, "date"],
        ["Reçu", 7, champ("recu")], ["Reçu le", 12, champ("date_reception"), "date"], ["Distribué", 10, champ("livre")], ["Distribué le", 13, champ("date_livraison"), "date"],
        ["Payé", 12, (x) => nombre(x.montant_paye), "euro"], ["Reste à payer", 14, (x) => Number(x.prix) * x.quantite - Number(x.montant_paye), "euro"], ["Mode", 10, champ("mode")], ["Payé le", 12, champ("date_paiement"), "date"], ["Remarque", 30, champ("remarque")]], c.data)],
      ["Paiements équipements", feuille([["Date", 12, champ("date_paiement"), "date"], ["Nom", 24, (x) => c.data.find((y) => y.id === x.commande_id)?.nom], ["Prénom", 18, (x) => c.data.find((y) => y.id === x.commande_id)?.prenom],
        ["Article", 36, (x) => c.data.find((y) => y.id === x.commande_id)?.article], ["Montant", 12, (x) => nombre(x.montant), "euro"], ["Mode", 10, champ("mode")]], p.data)],
      ["Stock", feuille([["Article", 38, (x) => x.article.nom], ["Taille", 9, champ("taille")], ["En stock", 10, champ("dispo")], ["Commandé pour le stock", 23, champ("attendu")], ["Mis de côté pour des membres", 28, champ("reserve")]], Equipements.calculerStock(r.data, c.data, k.data))],
      ["Corrections du stock", feuille([["Date", 12, champ("date_mouvement"), "date"], ["Article", 38, (x) => r.data.find((y) => y.id === x.article_id)?.nom], ["Taille", 9, champ("taille")], ["Nombre", 9, champ("nombre")], ["Raison", 40, champ("motif")]], k.data)],
    ]);
    const lien = document.createElement("a");
    lien.href = URL.createObjectURL(fichier);
    lien.download = `membres-roue-houdinoise-${Outils.aujourdhui()}.xlsx`;
    document.body.append(lien);
    lien.click();
    lien.remove();
    setTimeout(() => URL.revokeObjectURL(lien.href), 60000);
    return { nombre: membres.length };
  }

  return { telecharger };
})();
