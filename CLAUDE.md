# Membres La Roue Houdinoise – règles du projet

## Stack (à ne pas changer sans l'accord de l'utilisateur)
- HTML, CSS et JavaScript, sans framework
- Supabase : base de données et comptes
- Netlify : mise en ligne et liens de test

## Périmètre
- Rien hors `docs/PRD.md`. Toute autre idée va dans `docs/BACKLOG.md`.

## Façon de travailler
- Lire `docs/AVANCEMENT.md` au début de chaque session et le mettre à jour à la fin.
- Présenter un plan court avant de coder.
- Une fonctionnalité = une branche = une pull request, testée puis validée par l'utilisateur.
- Jamais de modification directe sur `main`.

## Sécurité
- Le dépôt est public : aucune donnée de membre dans le dépôt, même dans les tests : utiliser des noms inventés.
- Aucune clé secrète dans le code. Seule la clé publique de Supabase peut y figurer.
- Toute table a la sécurité par ligne (RLS) activée, avec accès réservé aux responsables autorisés.

## Conventions
- Interface en français, explications simples et sans jargon.
- Dates au format JJ/MM/AAAA, montants en euros (« 40,00 € »).
- Année de cotisation = année calendrier (fin au 31/12).
- L'application doit rester utilisable sur téléphone.
