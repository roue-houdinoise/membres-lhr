# PRD – Membres La Roue Houdinoise

*Version à valider, 26/12/2026. Les points marqués « à confirmer » sont des hypothèses.*

## Objectif
Remplacer le fichier Excel des membres par une application en ligne qui montre, pour chaque année, qui est affilié et qui a payé.

## Utilisateurs finaux
- **Responsables du club** (à confirmer : vous et quelques membres du comité, tous avec les mêmes droits). Aujourd'hui, il faut recopier un onglet Excel chaque année et plusieurs copies du fichier circulent.
- Les membres du club n'ont pas accès à l'application.

## Fonctionnalités V1
1. **Connexion sécurisée** : seuls les responsables autorisés voient les données. Chacun peut changer son mot de passe.
2. **Fiches des membres** : ajouter, modifier, supprimer et rechercher. Chaque fiche reprend les informations de l'Excel (coordonnées, naissance, téléphone du contact d'urgence, groupe 1 à 5).
3. **Affiliation par année** : type, statut, cotisation, équipement et paiement. On choisit l'année à l'écran et on peut y ajouter un membre à tout moment, y compris en 2026 après l'import.
4. **Cotisations des années à venir** : ouvrir 2027, 2028, etc., renouveler les membres qui restent, fixer les tarifs de l'année et voir qui doit encore payer.
5. **Import de départ et export Excel** : reprise de la liste actuelle, puis export servant de sauvegarde.

6. **Bulletins d'adhésion** : impression ou PDF, pour un membre ou selon les filtres, avec lettre du comité en option. Les textes se modifient dans l'application. Seules les coordonnées du membre sont préremplies.
7. **Liste de présence** à signer (A4 ou A3), d'après le modèle du club : seulement les cyclistes en règle de cotisation pour l'année choisie.
8. **Événements** (soupers, voyages en car) : nom, date, places, tarifs et menus libres ; une inscription par personne, membre ou non, avec paiement (liquide ou banque), liste d'attente et totaux. Jamais plus d'inscrits que de places. Puis impressions et export.
9. **Équipements** : catalogue et prix modifiables ; commandes par membre (date, article, taille, quantité) ; lots envoyés au fournisseur unique ; réception complète ou partielle ; distribution au membre ; paiement par article, complet ou partiel. Listes A4 ou A3 : commande au fournisseur, contenu du lot, pas encore reçu, reçu à distribuer, à payer, bon de commande vide.
10. **Stock d'équipements** : nombre disponible par article et par taille, inventaire et corrections datées avec leur raison, commandes au fournisseur pour le stock, commande d'un membre servie depuis le stock, liste A4 ou A3 et export. Le stock ne descend jamais sous zéro. Une commande envoyée au fournisseur est bloquée (correction possible avec avertissement) ; une taille qui ne convient pas se règle par un échange, sans modifier la commande. Sans valeur du stock, prix d'achat ni alerte.
11. **Caisse du jour** : pour une date choisie, total reçu en liquide et par banque, avec le nom, l'objet et le montant de chaque paiement (cotisations, cartes FBC, événements, équipements). Impression A4. Le mode de paiement est aussi noté pour les cotisations et les cartes.
12. **Demandes de paiement** (événements et équipements) : e-mail ou page imprimée avec le détail, le montant, un code QR de virement et une communication propre à chaque réservation ou membre. Envoi à une personne ou à tous ceux qui doivent encore payer, après vérification de la liste ; date du dernier envoi conservée ; essai possible à sa propre adresse. Les paiements reçus (cotisations, cartes, événements, équipements) se notent dans l'onglet Caisse, en liquide ou par banque, en cherchant le nom ou la communication : le statut est mis à jour partout. On indique le montant réellement reçu : s'il est trop petit, l'application propose un partage (personnes ou articles payés, puis un acompte) ; s'il est trop grand, seul ce qui est dû est noté et la différence est signalée. Une cotisation ou une carte se note seulement quand elle est payée en entier. Le bulletin d'adhésion porte un code QR sans montant, avec la référence du membre (COTIS-année-numéro). Envoi depuis l'adresse du club ; le mot de passe est un secret Supabase.

## Règles
- **Année calendrier** : une affiliation 2026 se termine le 31/12/2026, quelle que soit la date d'inscription.
- **Type** : cycliste ou sympathisant.
- **Statut** : membre simple, membre de l'assemblée générale ou membre du comité. Un membre du comité fait aussi partie de l'assemblée générale.
- Le type et le statut sont enregistrés par année, pour garder l'historique.
- **Inscription avec ou sans équipement** : la cotisation et l'équipement sont deux montants séparés, additionnés dans un total.
- **Montants proposés, modifiables** : cycliste 40 €, sympathisant 15 €, maillot manches courtes 35 €. Exemple : 40 € + 35 € = 75 €.
- **Ajout en 2026** : nouvelle fiche, ou membre existant retrouvé par la recherche pour éviter les doublons. L'affiliation est « à payer » tant que le paiement n'est pas noté.
- **Années à venir** : aucune limite d'année. Le renouvellement reprend le type et le statut de l'année précédente, sans équipement, et place les membres choisis « à payer ».
- **Tarifs par année** : changer le tarif 2027 ne modifie pas les montants de 2026. Tarifs 2027 confirmés : 40 € et 15 €.
- **Paiement anticipé** : une cotisation 2027 peut être notée dès décembre 2026. Elle vaut du 01/01/2027 au 31/12/2027.
- **Carte de la fédération (FBC)** : demandée année par année, avec son propre prix et son propre paiement, à part de l'inscription. Elle n'est pas reprise au renouvellement. Prix 2026 et 2027 pas encore connus. Les « oui » de l'Excel deviennent des cartes 2025, paiement non précisé.
- **Équipements** : une commande garde le nom et le prix de l'article au jour de la commande. On ne peut ni recevoir plus que commandé, ni distribuer plus que reçu, ni encaisser plus que le total.
- Un membre non renouvelé devient « ancien membre » et garde son historique. La suppression définitive reste possible.

## Données de départ
- La liste 2025 (114 membres) devient la liste de décembre 2026.
- Les 114 membres reçoivent une affiliation 2026 « payée », valable jusqu'au 31/12/2026.
- Les paiements notés pour 2025 sont repris comme historique (93 payés, 21 non payés).
- Pour 2026, le montant et la date de paiement restent vides : ils ne sont pas connus.
- Les noms de villes écrits de plusieurs façons sont harmonisés, après votre accord sur la liste des corrections.

## Hors cadre
- Présences aux sorties et cadeau d'assiduité (30 présences)
- Envoi d'e-mails de rappel pour les cotisations
- Accès des membres à leur propre fiche
- Paiement en ligne
- Valeur du stock, prix d'achat et alertes de stock bas

## V2
À choisir après quelques semaines d'utilisation. Candidats : liste de signatures pour l'assemblée générale, présences aux sorties.

## Niveau d'ambition
- Environ 115 membres et quelques responsables.
- Perdre les données serait grave : il faut une sauvegarde régulière.
- Données personnelles (naissance, adresse, contact d'urgence) : jamais dans GitHub, accès limité aux responsables.

## Stack
| Brique | Rôle | Coût |
|---|---|---|
| HTML, CSS, JavaScript | L'application, sans framework | 0 € |
| Supabase (offre gratuite) | Base de données et comptes | 0 € |
| Netlify (offre gratuite) | Mise en ligne et liens de test | 0 € |
| GitHub (dépôt public, sans aucune donnée de membre) | Sauvegarde du code | 0 € |

Limites de Supabase gratuit : pas de sauvegarde automatique, et mise en pause après une semaine sans activité (à relancer à la main). L'export Excel sert de sauvegarde. L'offre payante, à partir de 25 $ par mois, supprime ces limites.

## Design
Simple et lisible, en français, utilisable sur ordinateur et sur téléphone. Logo et couleurs du club si vous les fournissez.
