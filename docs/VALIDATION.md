# Validation de BébéSuivi 1.0

Validation effectuée le **28 novembre 2026**, sur macOS, avec Node.js 24.22.3 et Chrome 158.0.8127.38 piloté par Playwright 1.62.1. Le navigateur utilise un profil temporaire isolé, ensuite supprimé. Les tests n’ont pas enregistré de données dans un profil personnel.

**Résultat : 23 tests métier et 25 contrôles d’intégration réussis**, plus les contrôles de syntaxe JavaScript et du lanceur zsh. Aucun échec restant sur ces suites. Les captures ont été ouvertes et inspectées.

## Moteur métier — 23 tests réussis

Commande : `npm test`. Les tests fixent le fuseau à `Europe/Brussels` pour les assertions calendaires.

| Domaine | Vérification |
|---|---|
| START | Timestamp exact, côté inconnu conservé, aucun volume au sein |
| Récupération | Recalcul depuis les timestamps après sérialisation de l’état |
| Pause et changement de sein | Temps actifs exacts par côté, reprise et STOP |
| Changement de sein en cours | Aucune perte ni double comptage du temps |
| STOP en pause | Pause exclue de la durée active |
| Doublons | Deux START/STOP ne remplacent ni ne dupliquent une tétée |
| Horloge | Retour avant le début refusé explicitement |
| Chronos indépendants | Tétée et sommeil peuvent coexister |
| Volumes | Proposé moins restant, zéro explicite, inconnus et erreurs |
| Repas mixtes | Regroupement et ordre chronologique de numérotation |
| Minuit | Un complément après minuit garde le repas d’origine |
| Calendrier | Jour de 23 heures, semaine du lundi, mois civil |
| Sommeil à cheval sur minuit | Durées réparties aux bonnes dates |
| Douleur | Les réponses manquantes ne valent pas « sans douleur » |
| Pastilles | Exclusivité par thème, plusieurs observations personnelles |
| Tableaux croisés | Effectifs connus, groupes manquants et qualité inconnue |
| Repas précédent | Fenêtre de quatre heures et repas achevé |
| Édition | Segments invalides, chronologie et volumes rejetés |
| CSV | UTF-8/BOM, séparateur, échappement et neutralisation des formules |
| Démonstration | État réel indépendant et absence de sommeil fictif futur |
| GPS | Reconnaissance, précision insuffisante et ambiguïté |
| Chevauchements | Refus des doublons temporels du même type dans l’éditeur |
| Complément tardif | Un repas non achevé avant le sommeil est exclu du croisement |

## Navigateur — 25 contrôles réussis

Commande : `npm run test:browser`, avec `npm start` dans un autre terminal. Chrome doit être installé ; les instructions pour Chromium sont dans le README.

1. Journal réel initial vide, GPS et microphone désactivés par défaut.
2. START visible sans défilement à 390 × 844, au-dessus de la navigation mobile.
3. Début de tétée effectivement présent dans IndexedDB après START.
4. **Fermeture complète du processus du navigateur**, redémarrage avec le même profil, même identifiant de tétée et durée récupérée. Le passage de 12 minutes est simulé par un décalage contrôlé du timestamp ; le navigateur est réellement arrêté et relancé.
5. Pause, changement de côté pendant la pause, reprise, observation et STOP, sans ouverture de formulaire obligatoire.
6. Biberon : 120 ml proposés, 30 ml restants, 90 ml bus, même repas que la tétée.
7. Biberon invalide refusé, formulaire conservé, aucune entrée créée.
8. Chrono sommeil et lieu récupérés après rechargement.
9. Modification d’une note du journal persistée, en conservant exactement les segments et leur précision à la milliseconde.
10. Ajout d’un lieu et d’une pastille personnalisés.
11. Mode fictif séparé du réel ; statistiques et tableau croisé de qualité calculés sur la démonstration.
12. Téléchargement JSON complet, espace réel correctement étiqueté.
13. Téléchargement CSV avec les colonnes attendues.
14. Restauration JSON après confirmation explicite.
15. Deux onglets tentent simultanément START : une seule transaction réussit, l’autre est refusée.
16. **Réseau désactivé dans le navigateur**, rechargement depuis le service worker, START et STOP persistés sans accès réseau.
17. Manifeste analysé par Chrome sans erreur, mode `standalone`, icônes PNG 192/512 accessibles, service worker contrôlant la page.
18. Géolocalisation synthétique après consentement : centre habituel arrondi, nom seul sur l’événement.
19. Microphone synthétique après consentement : mesure locale réalisée, pistes terminées, seulement catégorie relative et timestamp conservés.
20. Les quatre écrans à **320, 390, 768 et 1440 px** sans débordement horizontal de la page.
21. Mode sombre appliqué et conservé.
22. Écriture IndexedDB refusée par une exception injectée, erreur affichée sans fausse activité sauvegardée ; nouvelle tentative réussie après rétablissement.
23. Aucune erreur JavaScript non gérée pendant le scénario. L’erreur d’écriture injectée est gérée et attendue.

Deux contrôles supplémentaires vérifient le récapitulatif après STOP et le raccourci mobile vers les automatismes. Les contrôles des statistiques couvrent aussi le changement d’indicateur et la répartition du sommeil par lieu.

Les captures de la suite sont dans `captures/` : accueil réel initial vide sur ordinateur et mobile, statistiques fictives explicitement étiquetées, accueil sombre avec données techniques de test. Ce sont des captures de l’application fonctionnelle, pas les maquettes de la conversation. Les valeurs des tests sont synthétiques.

## Ce que ces contrôles ne prouvent pas

| Point | État réel |
|---|---|
| Installation native iOS/Android/desktop | Critères techniques inspectés dans Chrome ; aucun clic d’installation ni cycle d’utilisation d’une PWA installée sur appareil physique vérifié |
| Verrouillage d’un téléphone | Mécanisme de timestamps et redémarrage du navigateur vérifiés ; pas de verrouillage réel d’un iPhone ou Android |
| Safari / Firefox | Non exécutés ici ; navigateur récent nécessaire, notamment pour les API JavaScript modernes |
| Microphone du téléphone | Signal synthétique testé ; seuils non calibrés, aucune validation acoustique matérielle |
| GPS réel | Coordonnées synthétiques testées ; précision intérieure et reconnaissance physique à vérifier |
| Disque réellement plein / panne électrique | Échec d’écriture injecté et traité ; pas de panne matérielle provoquée |
| Réseau réellement coupé | Mode hors ligne du navigateur testé ; pas de test radio sur appareil physique |
| Stockage à long terme | Pas de garantie de rétention ni de charge sur plusieurs années ; exports réguliers nécessaires |
| Changement manuel d’horloge | Retour en arrière testé ; saut vers l’avant après fermeture non détectable de façon fiable |
| Synchronisation familiale | Absente, volontairement non simulée ; architecture future documentée |

## Vérifications recommandées avant usage régulier sur téléphone

1. Héberger le dossier sous HTTPS, installer depuis Safari/Chrome et vérifier le journal de l’application installée.
2. Démarrer une tétée, attendre la confirmation, verrouiller quelques minutes, rouvrir, changer de côté, mettre en pause puis arrêter. Vérifier la ligne du journal.
3. Relancer en mode avion après un premier chargement complet en ligne ; vérifier START/STOP et l’export.
4. Créer une sauvegarde JSON, la conserver dans un espace privé puis vérifier une restauration volontaire.
5. Tester GPS et microphone uniquement si souhaités ; vérifier que le microphone s’arrête et que les lieux inconnus ne sont pas automatiquement inventés.

Le serveur de test local est arrêté à la fin de la livraison. Le lanceur Mac et les commandes du README le relancent. Aucun hébergement n’a été publié et aucune donnée n’a été synchronisée.
