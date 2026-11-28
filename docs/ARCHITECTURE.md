# Architecture — BébéSuivi

## Frontières

`domain.js` contient le modèle métier et des fonctions déterministes. Les changements sont appliqués par le dépôt `LocalRepository`. `app.js` n’annonce une sauvegarde qu’après l’événement `complete` de la transaction IndexedDB. Il n’existe aucun chemin qui sauvegarde seulement en mémoire en prétendant avoir réussi.

L’état comporte `schema`, `revision`, `entries`, `active` et `settings`. Les espaces `real` et `demo` sont deux clés indépendantes par compte de l’object store `states`, dans `bebesuivi-local-v1`. Le navigateur isole la base par origine. Une récupération explicite et transactionnelle peut copier l’ancien journal réel sans compte dans un espace vide. Un marqueur local empêche une seconde attribution.

## Cohérence et chronos

- Chaque mutation lit le dernier état et écrit le suivant dans **la même transaction readwrite**. Les transactions sont sérialisées par IndexedDB, y compris entre onglets. La copie affichée n’est pas la source d’autorité.
- Une durabilité `strict` est demandée lorsque l’API du navigateur l’accepte. Les garanties physiques finales restent celles de l’OS et du navigateur.
- START et STOP sont atomiques. STOP insère l’activité terminée et retire le chrono actif dans la même transaction. Un second START ne peut pas écraser une activité ouverte. Les clics de mutation de l’interface sont mis en file.
- Un `BroadcastChannel` réactualise les autres onglets. L’interface relit aussi les données lorsqu’elle redevient visible. La protection transactionnelle existe même si `BroadcastChannel` est indisponible.
- L’édition d’un événement déjà modifié dans un autre onglet est refusée en comparant `updatedAt`.
- Une tétée contient des segments `{side, start, end}`. `end: null` signifie que le segment tourne. Une pause ferme le segment ; une reprise en ouvre un nouveau. Un changement de côté pendant une pause ne reprend pas automatiquement. `side: null` signifie inconnu.
- Les timestamps ne sont jamais remplacés par un compteur incrémental. Le rafraîchissement d’écran toutes les secondes est uniquement visuel. La fermeture du navigateur ne réclame aucun code de fond pour récupérer le temps écoulé.
- Un sommeil a `start` et `end`, plus le lieu, la qualité subjective, les réveils et les observations facultatives. Les chronos tétée et sommeil sont indépendants.
- Un retour de l’horloge de l’appareil avant un segment actif est refusé lors de la mutation. Les sauts d’horloge vers l’avant ne peuvent pas être détectés de façon fiable après une fermeture ; une correction manuelle reste possible.

Le dépôt sauvegarde actuellement l’état complet à chaque mutation : simplicité et atomicité adaptées à une première version. Pour plusieurs années de données, prévoir des stores par événement et des index par date/repas, ainsi que des agrégats et une pagination du journal. Les tris et analyses actuels sont réalisés en mémoire.

## Repas et statistiques

Chaque prise alimentaire possède un UUID d’événement et un `mealId`. Le numéro de repas est dérivé et recalculé selon le premier début du groupe et la date locale. Il n’est pas utilisé comme identifiant. Le CSV expose l’identifiant, le numéro et le jour du groupe. Le JSON garde les segments détaillés.

Les valeurs inconnues utilisent `null`, distinct de zéro. Pour le biberon, `bu = proposé − restant` n’existe que si les deux valeurs sont connues. Une tétée ne comporte aucun champ de volume calculé.

Les durées sont tronquées aux bornes des périodes par intersection des timestamps. Les semaines commencent le lundi, avec des bornes calendaires locales qui prennent en compte le changement d’heure. Les effectifs d’événements correspondent aux débuts dans la période ; les durées peuvent donc être positives avec aucun nouveau début, par exemple un sommeil qui traverse minuit. Ce choix est indiqué dans le guide.

Les tableaux croisés ne comblent aucune observation. Les effectifs globaux, connus et manquants sont distincts. Les écarts descriptifs nécessitent deux groupes avec au moins trois mesures ; ce seuil d’affichage n’est pas une preuve de fiabilité statistique. Aucun coefficient de corrélation ni test de significativité n’est présenté.

## Confidentialité et réseau

L’application charge ses fichiers depuis sa propre origine. Le service worker ne met en cache que ces fichiers. Les exports sont créés localement. L’API de la même origine traite les comptes, sessions, journaux, retours et notifications. La synchronisation transmet les activités, dont leur signal d’ambiance indicatif lorsque renseigné, et les réglages du journal. Les coordonnées des lieux habituels et les consentements des capteurs restent locaux.

Les coordonnées des lieux habituels arrondies sont des données sensibles, même arrondies. Elles ne quittent pas cet appareil sauf dans une sauvegarde JSON volontaire. Les événements ne conservent que leur libellé. Il n’y a aucun `watchPosition`.

La mesure d’ambiance utilise une amplitude Web Audio temporaire dans un tableau de travail, ensuite abandonné. Seules une catégorie relative et la date de mesure sont conservées. Les pistes sont fermées dans `finally` et la visibilité de la page interrompt la mesure.

La dictée d’un retour est un parcours séparé de la mesure d’ambiance. Elle utilise `MediaRecorder` dans une session liée au compte et indépendante du panneau. Des segments audio autonomes sont conservés en mémoire puis transmis pour transcription après l’arrêt. Les reprises gardent les segments déjà traités. Le moteur de Fiche Technique repris dans `api/feedback-ai.mjs` produit un texte nettoyé et une synthèse. Le texte original et la version relue restent distincts. La saisie seule ne crée aucun retour enregistré et l’envoi est explicite.

Le serveur Node écoute en boucle locale. SQLite stocke les comptes, les journaux, les retours et les notifications. Les mots de passe sont salés et hachés avec scrypt. Les invitations et sessions sont aléatoires, expirables et stockées par empreinte. Les sessions utilisent un cookie HttpOnly et Secure en HTTPS. Les écritures sont réservées à l’origine attendue, les opérations d’administration au rôle administrateur. L’accès hors ligne au journal repose sur la dernière session locale non expirée. Le serveur revalide les permissions quand le réseau revient.

L’application ne chiffre pas IndexedDB ni les exports. Elle repose sur l’isolation du navigateur et sur la protection du compte utilisateur de l’appareil. Une sauvegarde JSON validée remet GPS et microphone à désactivé. Les textes affichés sont échappés avant insertion dans le DOM. Les formules CSV sont neutralisées.

## Synchronisation et assistance

Le compte de la session détermine le journal visé par `/api/journal`. Le serveur valide la projection de `journal-data.js` et compare la révision dans une transaction SQLite. Une écriture identique peut être rejouée sans créer une nouvelle révision. Une version divergente est refusée.

Le navigateur conserve la dernière révision et sa copie de référence dans IndexedDB. Il rapproche cette référence, le journal local et le dernier journal serveur. Les créations et modifications distinctes sont fusionnées par identifiant d’activité. Une même activité modifiée de deux façons, deux chronos incompatibles ou un chevauchement nouvellement introduit demandent une décision. Une importation ancienne ou une modification hors ligne est synchronisée dès que possible. La démonstration reste indépendante.

L’administration consulte explicitement un journal depuis son propre compte. La route de consultation est en lecture seule et écrit les identifiants du lecteur et du compte consulté ainsi que l’horodatage dans `journal_accesses`. Les données consultées restent en mémoire dans cette vue. L’API de transcription reçoit seulement le contenu d’un retour volontaire.

La table `password_reset_tokens` réserve les empreintes, l’expiration et l’usage unique pour un futur parcours de récupération par e-mail. Les liens d’invitation et de renouvellement restent créés par l’administration. L’API publique de réinitialisation et l’envoi d’e-mails n’ont pas été activés.
