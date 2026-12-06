# Accueil — Prompt 2

## À construire
- Remplacer l’accueil vide par le titre et le sous-titre fournis, traduits en DE/FR.
- Ajouter deux grandes cartes : scanner le carnet → `/booklet`, nouvelle consultation → `/consultation`. Côte à côte en paysage et empilées en portrait, hauteur minimale de 160 px.
- Ajouter les trois exemples exacts dans la langue sélectionnée. Chaque clic garde la question en mémoire et ouvre `/consultation`, sans l’ajouter à l’URL.
- Afficher le rappel lorsque le canton n’est pas sélectionné, avec un bouton qui place le focus sur le sélecteur de l’en-tête ; les cartes restent utilisables.
- Ajouter le petit lien « So funktioniert es / Comment ça marche ».

## Limites
Conserver l’apparence existante et les fichiers protégés. Aucun moteur, appel externe ni stockage patient ajouté. Les pages de destination restent provisoires.

## Détails techniques
- Utiliser `useT()`, `AppState`, les liens TanStack et le composant Button existant.
- Centraliser les nouvelles étiquettes dans `src/i18n/ui.ts` avec DE/FR obligatoires.
- Compléter les titres et descriptions propres aux pages existantes, sans changer leur contenu.
- Documenter la règle de navigation des exemples dans `AGENTS.md`.

## Vérification
- Tests ciblés de navigation et du passage des exemples en mémoire.
- Vérifier les cartes, les trois exemples en DE/FR, l’apparition/disparition du rappel et son bouton.
- Vérifier absence de texte patient dans l’URL et dans le stockage, persistance langue/canton et absence d’erreurs console.
- Vérifier les tailles 1024×768, 768×1024 et 624×744, sans débordement.
