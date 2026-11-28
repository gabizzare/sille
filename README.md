# BébéSuivi — suivi des tétées, des biberons et du sommeil

Application en français pour noter les tétées, les biberons et le sommeil. PWA locale, sans compte, sans serveur de données, sans télémétrie. Les données réelles commencent avec un journal vide. La démonstration dispose de son propre espace de stockage.

## Lancer sur votre Mac

Décompresser le dossier puis double-cliquer **Lancer-sur-Mac.command**. Le lanceur utilise Node.js s’il est disponible, sinon Python 3, puis ouvre le navigateur. Garder sa fenêtre ouverte pendant l’utilisation du serveur local ; Ctrl + C l’arrête. Si macOS refuse l’ouverture du fichier téléchargé, utiliser l’une des commandes ci-dessous dans un terminal ouvert dans le dossier.

## Lancer depuis un terminal

Installer [Node.js 20 ou plus récent](https://nodejs.org/) si nécessaire. Ouvrir un terminal dans ce dossier, puis :

```sh
npm start
```

Ouvrir **http://127.0.0.1:4173** dans un navigateur récent. Aucune installation de dépendance n’est nécessaire pour utiliser l’application : les fichiers sont directement exécutables. `npm install` sert uniquement à installer l’outil facultatif de tests navigateur.

Alternative sans Node.js, avec Python 3, depuis le même dossier :

```sh
python3 -m http.server 4173 --bind 127.0.0.1
```

Ouvrir la même adresse. Ne pas ouvrir `index.html` par double-clic : le mode `file://` ne permet pas le service worker et peut empêcher le stockage.

L’adresse et le port forment l’identité du stockage. Conserver la même adresse : `localhost` et `127.0.0.1`, deux ports différents ou deux navigateurs disposent de journaux différents.

## Installer sur téléphone ou ordinateur

1. Héberger **le contenu de ce dossier** sur un hébergement statique **HTTPS**, idéalement dans un répertoire dédié. Aucun service applicatif ni base distante n’est nécessaire. Les sous-répertoires sont pris en charge.
2. Ouvrir l’adresse une première fois en ligne. Attendre « Prêt hors connexion ».
3. Sur iPhone/iPad : Safari → Partager → Sur l’écran d’accueil. Sur Android/Chrome ou ordinateur : menu du navigateur → Installer l’application, si cette option est proposée.
4. Ouvrir l’application installée une première fois et vérifier son journal avant de s’en servir hors connexion.

Le serveur fourni convient au développement local. Une adresse HTTP sur le réseau local, par exemple `http://192.168…`, ne suffit pas pour l’installation PWA et les capteurs sur la plupart des appareils. `127.0.0.1` désigne l’appareil qui ouvre la page : ce n’est pas l’adresse de votre ordinateur depuis un téléphone. Pour un usage sur téléphone, prévoir l’hébergement HTTPS.

L’interface d’installation dépend du système et du navigateur. L’installation physique sur iPhone/Android n’a pas été vérifiée ici ; consulter [le rapport de validation](docs/VALIDATION.md). Le manifeste, ses icônes et le service worker sont fournis.

## Au quotidien

- **Tétée :** START sauvegarde immédiatement l’heure de début. STOP termine et sauvegarde sans formulaire. L’écran « Tétée enregistrée » permet ensuite d’ajouter des pastilles, un complément ou des notes. Le choix du sein et les observations sont facultatifs. Un côté non confirmé reste inconnu. Pause/Reprendre et les boutons gauche/droit conservent les temps actifs par côté.
- **Écran fermé ou verrouillé :** le navigateur peut suspendre le code. Le temps est recalculé à la réouverture depuis les timestamps sauvegardés, pauses exclues. La sauvegarde doit avoir été confirmée avant la fermeture. Un changement manuel d’horloge pendant une activité peut nécessiter une correction.
- **Biberon :** renseigner le proposé et le restant pour calculer le volume bu. Un champ vide reste inconnu. Saisir explicitement `0` si rien ne reste. Le type de lait est facultatif. Aucun volume n’est extrapolé depuis une tétée.
- **Complément :** choisir le repas dans le formulaire, ou utiliser « + Complément » après une tétée. La routine peut préremplir un repas récent : le regroupement reste visible et modifiable. Les repas sont numérotés par jour, selon le premier événement du groupe. Un repas traversant minuit garde son jour de début.
- **Sommeil :** démarrer au coucher et arrêter au réveil. Choisir un lieu ou laisser inconnu. Qualité, observations et nombre de réveils se précisent ensuite dans le journal.
- **Correction :** toucher une ligne du journal. Les heures, temps actifs, volumes, repas, notes et observations sont modifiables. Pour une tétée passée, les durées sont saisies en secondes par côté ; le reliquat entre début et fin compte comme pause. Le journal permet aussi d’ajouter et de supprimer un événement. Les activités de même type qui se chevauchent sont refusées dans l’éditeur pour éviter un double comptage.
- **Démonstration :** Réglages → Explorer la démonstration. Les exemples portent une bannière persistante et ne sont jamais fusionnés avec le journal réel. Les sauvegardes fictives ne peuvent pas être restaurées dans l’espace réel.

Le raccourci **Routines** ouvre les automatismes. Les exports, la localisation et le microphone se trouvent dans **Réglages → Confidentialité**.

Les 8 lieux initiaux sont : lit bébé, berceau, lit cododo, dans les bras, porte-bébé, poussette, siège auto (transport), autre lieu. Ils servent à décrire des observations. Ils ne constituent pas des recommandations de couchage. On peut ajouter, renommer ou retirer les lieux et les pastilles. Les anciens événements gardent leur libellé historique.

## Statistiques et comparaisons

- Jour, semaine civile du lundi au dimanche, mois civil ; date de référence modifiable.
- Tétées, temps actifs et temps par sein, repas et repas mixtes, volume bu connu au biberon, sommeils, intervalles et moyennes.
- Durées réparties sur les jours réellement traversés, selon l’heure locale de l’appareil. Les nombres d’activités et les moyennes portent sur les activités ayant commencé dans la période ; le nombre de repas porte sur le début du groupe.
- Les chronos encore ouverts sont exclus des statistiques, clairement annoncées comme activités terminées. Les instants sont conservés en UTC ; changer de fuseau modifie le regroupement calendaire.
- Tableaux sommeil × lieu, tranche horaire, repas précédent ou ambiance observée ; durée ou qualité moyenne. Le repas précédent est le dernier repas terminé dans les quatre heures avant l’endormissement, fenêtre explicitement indiquée.
- Tableau position × douleur signalée. La fréquence utilise seulement les tétées avec un ressenti explicite. L’absence de saisie n’est pas interprétée comme « sans douleur ».
- Effectifs connus, groupes et mesures manquants sont affichés. Les écarts descriptifs ne sont proposés qu’entre groupes comprenant au moins trois valeurs, avec avertissement sur les faibles effectifs. Il n’y a ni diagnostic, ni modèle prédictif, ni recommandation de volume de lait.

Il s’agit de descriptions du journal, sans ajustement selon l’âge ni contrôle des facteurs confondants. Une association ne prouve pas une causalité. La mesure subjective de qualité vaut 1 (difficile), 2 (intermédiaire), 3 (paisible).

## Capteurs et routines

Les deux capteurs sont **désactivés par défaut** et nécessitent le consentement du navigateur.

**Localisation :** ajouter volontairement un lieu habituel à la position actuelle, puis activer la reconnaissance. Les coordonnées habituelles sont arrondies à 0,001° (précision géographique variable) et conservées uniquement dans les réglages locaux, avec un rayon de 300 m. L’événement conserve seulement le nom du lieu reconnu, jamais la position brute. Une précision insuffisante, un refus ou une ambiguïté donnent un lieu inconnu. La localisation est ponctuelle au START d’une tétée, ou à la demande ; elle ne permet pas de déterminer sûrement intérieur/extérieur. Les lieux habituels se suppriment individuellement.

**Microphone :** une fois l’option activée, le bouton « Mesurer 3 s » analyse localement l’amplitude avec Web Audio, uniquement sur demande. Les pistes sont arrêtées après trois secondes, en cas d’erreur ou lors du passage en arrière-plan. Aucun enregistrement audio, buffer audio durable ou fichier n’est conservé. Seuls le groupe de signal relatif (faible/moyen/élevé) et l’heure de mesure sont stockés. Les seuils sont non calibrés et ne permettent pas une comparaison fiable entre téléphones. La fonction est facultative et ne bloque pas les chronos.

**Routines réglables :** proposition d’alternance de sein à confirmer, proposition de repas mixte avec fenêtre modifiable, suggestion de suivi du sommeil après « endormi·e au sein », rappel d’une tétée oubliée dans l’application ouverte, plage nocturne en mode automatique. Aucun rappel ne se déclenche lorsque l’application est fermée ; aucune observation ni heure de sommeil n’est déduite automatiquement.

## Sauvegarder et restaurer

Dans Réglages → Confidentialité, choisir Sauvegarde JSON ou Export CSV.

- **JSON :** sauvegarde complète de l’espace courant, chronos ouverts et réglages compris. Les lieux habituels arrondis sont inclus ; protéger le fichier. La restauration nécessite une confirmation explicite et remplace cet espace. Elle réinitialise les consentements des capteurs à désactivé.
- **CSV :** activités terminées, timestamps ISO UTC, identifiants et numéros de repas, durées actives/par côté, volumes, observations et notes. Séparateur point-virgule, UTF-8 avec BOM, cellules protégées contre les formules de tableur. Les valeurs inconnues restent vides.
- **Stockage persistant :** une demande facultative est proposée dans Réglages ; le navigateur décide. Ce n’est pas une sauvegarde indépendante.

Les données locales peuvent disparaître en cas d’effacement des données de navigation, d’espace disque insuffisant, de désinstallation ou de politique du système. Exporter régulièrement. Le mode privé peut limiter le stockage. Les fichiers de sauvegarde ne sont pas chiffrés par l’application.

## Fichiers du projet

```text
index.html                 Point d’entrée et métadonnées iOS
styles.css                 Interface responsive et thèmes
src/app.js                 Écrans, formulaires, routines et orchestration
src/domain.js              Chronos, repas, validation, statistiques et export
src/storage.js             Dépôt IndexedDB, transactions atomiques et onglets
src/sensors.js             Géolocalisation et amplitude sonore locale
sw.js                      Cache de l’application pour l’usage hors connexion
manifest.webmanifest       Identité et installation PWA
icons/                     SVG source et PNG 180/192/512, dont maskable
server.mjs                 Serveur local sans dépendance
tests/                     Tests métier et intégration navigateur
docs/                      Architecture, validation, captures d’écran
```

JavaScript natif en modules, HTML et CSS. Ce choix évite une compilation ou des dépendances pour démarrer cette première version et garde l’application intégralement hors connexion. Le moteur et le dépôt sont séparés de l’interface pour permettre leur migration vers une interface React/TypeScript si nécessaire.

## Vérifications reproductibles

Tests métier (aucune dépendance) :

```sh
npm test
npm run check
```

Tests navigateur facultatifs : démarrer `npm start` dans un premier terminal ; dans un second, depuis ce dossier :

```sh
npm install
npm run test:browser
```

Chrome doit être installé. Pour utiliser Chromium Playwright à la place :

```sh
npx playwright install chromium
BROWSER_CHANNEL=chromium npm run test:browser
```

Les tests utilisent un profil temporaire isolé et le suppriment après vérification. Ils ne manipulent pas votre navigateur personnel. Ils créent des captures dans `docs/captures/`. Les détails et les limites de validation figurent dans [docs/VALIDATION.md](docs/VALIDATION.md).

## Déploiement et mises à jour

Servir les fichiers sous HTTPS avec les bons types MIME : `text/javascript` pour `.js`, `application/manifest+json` pour le manifeste. Éviter la mise en cache HTTP de `sw.js`. Le serveur fourni ajoute une politique de sécurité du contenu et n’autorise les capteurs que pour l’origine courante ; reprendre ces en-têtes sur l’hébergement final si possible. Aucune publication n’a été effectuée pour cette livraison de fichiers.

À chaque nouvelle version du code, augmenter `CACHE` dans `sw.js`. Le nouveau service worker attend la fermeture de tous les onglets de l’application avant de remplacer la version précédente ; il ne force pas un rechargement pendant un chrono. Les données IndexedDB restent indépendantes du cache. La première ouverture hors connexion n’est pas possible sans un premier chargement complet en ligne.

## Interface

Les deux maquettes ont guidé la palette lavande, les cartes pastel, le cadran de tétée, la confirmation et la navigation mobile. Les indicateurs affichent les données du journal. Les écrans utilisent les fonctions de la PWA, avec un accès aux réglages et au mode sombre.

## Limites et prochaines étapes

- Pas de synchronisation familiale, compte, chiffrement applicatif du stockage local, serveur ou sauvegarde automatique distante. Ne pas ouvrir deux copies sur deux appareils en espérant une fusion.
- Pas de notifications de fond, widget écran verrouillé, mesure audio continue ou mesure du volume au sein.
- Pas de suivi des couches, du poids, du tire-lait ou de plusieurs enfants dans cette version.
- Pas de statistique causale, ajustement sur l’âge ou recommandation médicale. Les tableaux croisés sont descriptifs.
- L’édition manuelle de durées par sein peut reconstruire des segments consécutifs : si les durées ou l’amplitude sont changées, l’ordre précis des alternances et des pauses initiales n’est pas préservé. Les segments sont conservés si l’on modifie seulement une note ou décale l’activité sans modifier sa durée.
- Vérifier sur les appareils réels avant un usage régulier : stockage en PWA iOS, installation Android/iOS, verrouillage prolongé, autorisations GPS/micro et gestion de l’espace disque. Ces comportements dépendent du navigateur.


Voir [l’architecture et la trajectoire de synchronisation](docs/ARCHITECTURE.md). Documentation technique consultée : [IndexedDB](https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API), [installation PWA](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable), [autorisation microphone](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia).
