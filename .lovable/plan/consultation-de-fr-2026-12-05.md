# Consultation DE/FR

## Résultat attendu

Remplacer la page Consultation provisoire par le formulaire décrit dans votre fichier, en conservant le style pharmacie, les routes et la confidentialité actuels.

## Prérequis manquant

`src/lib/contracts.ts` existe, mais `src/lib/engine.ts` et les mocks ne sont pas présents dans ce projet. Leur livraison par le tech lead est nécessaire pour brancher et vérifier le parcours demandé. Aucun moteur, faux verdict ou remplacement de façade ne sera créé dans les fichiers de présentation.

## À construire

1. **Arrivée et question libre** : reprendre les données en mémoire et le canton de la pharmacie ; traiter la question en attente via la façade ; afficher chargement, « Compris : » avec éléments supprimables, refus sans réponse partielle, ou erreur avec réessai et saisie manuelle.
2. **Informations de base** : âge de 0 à 120 ans ou date de naissance suisse, canton, sélection des huit vaccins. Le calcul de l’âge reste au moteur.
3. **Questions complémentaires** : afficher uniquement les questions renvoyées par le moteur, dans son ordre, avec leur raison. Accepter Oui / Non / Je ne sais pas, nombre, choix et canton ; replier les réponses avec une commande Modifier.
4. **Résultat** : barre de commande fixe au bas de la consultation ; bouton actif uniquement si âge ou date de naissance et canton sont renseignés. Conserver l’entrée et le résultat en mémoire puis ouvrir `/result`, sans construire cette autre page.
5. **Langues et style** : tous les nouveaux libellés dans `ui.ts`, y compris les dix types de question et les situations reconnues ; changement DE/FR sans perdre les réponses ; contrôles partagés et tokens existants.

## Détails techniques

- Lire les signatures et dépendances de la façade livrée avant de l’importer ; aucune importation directe de `src/mocks` ou `src/engine`.
- Utiliser exclusivement `newPatientInput`, `parseQuestion`, `getFollowUpQuestions`, `applyAnswer`, `evaluateConsultation` et `render` pour les opérations du moteur.
- Garder les réponses, la question et les données reconnues en mémoire React ; ne rien ajouter aux URL ou au stockage du navigateur.
- Préserver les contrats, fichiers protégés et métadonnées propres à la route Consultation.
- Découper le formulaire et les questions en petits éléments de présentation si nécessaire ; documenter cette organisation dans `AGENTS.md`.

## Vérification

- Exemple 1 : 55 ans, ZH, grippe et zona ; questions immunodéficience, maladie pulmonaire chronique et carnet fournies par le mock livré.
- « Je ne sais pas » accepté ; réponse modifiable ; changement de langue conservant les valeurs.
- Activation du résultat avec âge **0** compris, limites 0–120, et canton obligatoire ; sauvegarde en mémoire et navigation vers `/result`.
- Refus, erreur et réessai sans préremplissage partiel ni résultat inventé.
- Tests ciblés et parcours navigateur à 1024×768 et 768×1024 ; absence de débordement, fuite de données et erreur console.

La vérification complète du parcours reste bloquée tant que la façade et ses dépendances ne sont pas livrées.