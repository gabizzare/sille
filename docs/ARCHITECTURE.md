# Architecture — BébéSuivi 1.0

## Frontières

`domain.js` contient le modèle métier et des fonctions déterministes. Les changements sont appliqués par le dépôt `LocalRepository`. `app.js` n’annonce une sauvegarde qu’après l’événement `complete` de la transaction IndexedDB. Il n’existe aucun chemin qui sauvegarde seulement en mémoire en prétendant avoir réussi.

L’état comporte `schema`, `revision`, `entries`, `active` et `settings`. Les espaces `real` et `demo` sont deux clés indépendantes de l’object store `states`, dans `bebesuivi-local-v1`. L’identité de la base dépend de l’origine du site. Les noms d’object store et la version doivent faire l’objet de migrations lors d’une évolution incompatible.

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

L’application ne fait que charger ses propres fichiers statiques. Aucune police distante, bibliothèque CDN, analytics ou API distante. Le service worker met seulement les fichiers de l’application en cache. Les exports sont créés localement et téléchargés.

Les coordonnées des lieux habituels arrondies sont des données sensibles, même arrondies. Elles ne quittent pas cet appareil sauf dans une sauvegarde JSON volontaire. Les événements ne conservent que leur libellé. Il n’y a aucun `watchPosition`.

Le microphone n’utilise pas `MediaRecorder`. Une source Web Audio fournit une amplitude temporaire dans un tableau de travail, ensuite abandonné. Seule une catégorie relative et le timestamp sont conservés. Les pistes sont fermées dans `finally` et la visibilité de la page interrompt la mesure.

L’application ne chiffre pas IndexedDB ni les exports. Elle repose sur l’isolation du navigateur et sur la protection du compte utilisateur de l’appareil. Une sauvegarde JSON validée remet GPS et microphone à désactivé. Les textes affichés sont échappés avant insertion dans le DOM. Les formules CSV sont neutralisées.

## Évolution vers un partage familial réel

Cette livraison n’a ni adaptateur distant factice ni indicateur « synchronisé ». Une future synchronisation devra être implémentée et validée avant de l’annoncer.

Le point d’extension est le dépôt : préserver la sémantique locale immédiate, ajouter un journal transactionnel d’opérations et un adaptateur distant séparé. Les UUID d’événements et `mealId` sont déjà indépendants du navigateur ; `schema`, `revision` et `updatedAt` facilitent la migration, mais ne constituent pas un protocole de synchronisation.

À concevoir avant production familiale :

1. Comptes, authentification robuste, invitations explicites, adhésion/révocation d’un foyer et autorisations par enfant.
2. Contrôles d’accès appliqués **au serveur**, TLS, gestion des secrets et choix documenté du chiffrement et des sauvegardes.
3. Identifiants d’opération idempotents, outbox locale, versions par événement, suppressions avec tombstones, reprise, résolution des conflits et migration des schémas.
4. Règles explicites pour deux chronos lancés sur deux appareils hors connexion ; ne pas fusionner silencieusement des sessions concurrentes.
5. Politique de minimisation, export/suppression, rétention, journal d’accès, sécurité des invitations et tests d’isolation entre familles.
6. Vérification sur iOS/Android réels, restauration après panne, charge et chiffrement éventuel de bout en bout avec stratégie de récupération.

La synchronisation pourrait recevoir seulement les noms de lieux ; ne pas transférer les centres GPS habituels sans une finalité et un consentement explicites.
