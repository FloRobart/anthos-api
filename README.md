# Anthos — API

# Table des matières

<details>
<summary>Expand contents</summary>

- [Anthos — API](#anthos--api)
- [Table des matières](#table-des-matières)
- [Présentation](#présentation)
- [Fonctionnalités](#fonctionnalités)
- [Routes](#routes)
  - [Empreinte d'un fichier de musique](#empreinte-dun-fichier-de-musique)
  - [Lecture dans un navigateur](#lecture-dans-un-navigateur)
- [Protocole de synchronisation](#protocole-de-synchronisation)
- [Limites](#limites)
- [Technologies utilisées](#technologies-utilisées)
- [Installation](#installation)
  - [Pour le développement](#pour-le-développement)
  - [Pour la production](#pour-la-production)
- [Auteur](#auteur)
- [Report de bug et suggestions](#report-de-bug-et-suggestions)
- [License](#license)

</details>

# Présentation

Anthos est un lecteur de musique locale dont la lecture aléatoire est **pondérée** : chaque musique a une fréquence d'apparition, que l'utilisateur augmente ou diminue avec les boutons `+` et `−`. La synchronisation est optionnelle : l'application fonctionne entièrement sans compte.

Cette API synchronise, entre les appareils d'un utilisateur connecté avec [FlorAccess](https://github.com/FloRobart/FlorAccess_server) :

- la **bibliothèque** : les musiques, identifiées par l'empreinte de leur fichier, avec leurs tags (titre, artiste, album, pochette...) ;
- les **fréquences** de lecture (`weight_level`, de -10 à +20 : chaque niveau multiplie la probabilité d'une musique par 1,25), le nombre d'écoutes et la date de la dernière écoute ;
- les **playlists**, dont les **favoris**, une playlist créée d'office que l'on ne peut pas supprimer ;
- les **fichiers de musique** eux-mêmes : un appareil envoie les fichiers qu'il est le seul à avoir, les autres les téléchargent, et la version web les lit directement depuis le serveur.

Les fichiers sont rangés sur le disque (un volume Docker en production), par utilisateur et par empreinte : un même fichier n'est jamais stocké deux fois pour un utilisateur. La base de données (dépôt [anthos-database](https://github.com/FloRobart/anthos-database)) ne garde que les métadonnées.

Un utilisateur n'atteint que ses propres données : chaque requête SQL filtre par utilisateur, et une musique d'un autre utilisateur répond `404`, comme une musique qui n'existe pas. Un compte dont l'adresse email n'est pas vérifiée (`is_verified_email` faux) est refusé avec `401`.

# Fonctionnalités

- [x] Synchronisation de la bibliothèque, des fréquences, des écoutes et des playlists, par pages, sans jamais perdre une modification
- [x] Résolution des conflits : la modification la plus récente gagne, quel que soit l'ordre des synchronisations ; les écoutes s'additionnent
- [x] Envoi d'un fichier de musique (mp3, flac, ogg, oga, opus, m4a, aac, wav, webm), lu par morceaux, jusqu'à 512 Mio
- [x] Lecture des tags et de la pochette du fichier reçu
- [x] Lecture et téléchargement des fichiers par plages d'octets (`Range`), avec un jeton de lecture utilisable dans une balise audio
- [x] Quota de stockage par utilisateur (20 Gio par défaut)
- [x] Suppression de toutes les données d'un utilisateur, lorsqu'il supprime son compte
- [x] Authentification par FlorAccess
- [x] Documentation Swagger en développement (`/api-docs`)

# Routes

Toutes les routes exigent l'en-tête `Authorization: Bearer <JWT>`, sauf `GET /`, `GET /health` et la lecture des fichiers (`GET /streams/...`), qui demande un jeton de lecture à la place.

| Méthode | Route | Rôle |
| --- | --- | --- |
| `GET` | `/` | Le serveur tourne (aucune authentification) |
| `GET` | `/health` | Le serveur, sa base de données et son stockage répondent (aucune authentification) |
| `GET` | `/sync/changes?since=&limit=` | Une page des modifications faites après la version `since` |
| `POST` | `/sync/changes` | Envoi des modifications d'un appareil |
| `PUT` | `/tracks/:fingerprint/file` | Envoi du fichier d'une musique |
| `POST` | `/streams/tokens` | Création d'un jeton de lecture (12 heures par défaut) |
| `GET` | `/streams/:fingerprint?token=` | Lecture ou téléchargement du fichier d'une musique, par plages |
| `GET` | `/streams/:fingerprint/cover?token=` | Pochette d'une musique, lue dans les tags de son fichier |
| `GET` | `/storage` | Place occupée par les fichiers de l'utilisateur, et son quota |
| `DELETE` | `/storage` | Suppression de toutes les données de l'utilisateur |

Le détail de chaque route (corps, réponses, erreurs) est dans la documentation Swagger, servie en développement à l'adresse `/api-docs`.

Le fichier d'une musique s'envoie tel quel dans le corps de `PUT /tracks/:fingerprint/file`, avec son nom dans l'en-tête `X-File-Name` (en UTF-8 s'il contient des accents) et sa taille dans `Content-Length`. Le quota et la place libre sont vérifiés avant de lire le corps. L'API calcule l'empreinte des octets reçus au fil de l'eau : s'ils ne donnent pas l'empreinte de l'URL, le fichier est refusé (`400`). Elle lit ensuite ses tags : les tags présents dans le fichier remplacent les métadonnées déclarées par l'appareil, les autres sont gardées. Un fichier dont l'API ne sait pas lire le format est refusé (`415`). Un fichier envoyé pour une musique supprimée la restaure.

## Empreinte d'un fichier de musique

Une musique est identifiée par l'empreinte de son fichier : le **SHA-256**, en hexadécimal minuscule, de :

1. la taille du fichier, en entier non signé de 64 bits gros-boutiste ;
2. ses 64 premiers Kio (le fichier entier s'il est plus petit) ;
3. ses 64 derniers Kio (le fichier entier s'il est plus petit).

Un appareil qui parcourt des milliers de fichiers ne lit ainsi que 128 Kio de chacun. L'application calcule la même empreinte, vérifiée par le même jeu de test des deux côtés (`tests/core/utils/fingerprint.spec.ts`).

## Lecture dans un navigateur

Une balise `<audio>` ne peut pas envoyer d'en-tête `Authorization`. La version web demande donc un **jeton de lecture** (`POST /streams/tokens`), qu'elle met dans l'URL des fichiers (`?token=...`). Le jeton ouvre tous les fichiers et toutes les pochettes de l'utilisateur, et rien d'autre, jusqu'à son expiration (`STREAM_TOKEN_DURATION`, 12 heures par défaut) : la version web en demande un nouveau avant. Il ne contient que l'identifiant de l'utilisateur et sa date d'expiration, signés par l'API (HMAC-SHA-256, clé `STREAM_SIGNING_KEY`), qui le vérifie sans interroger personne. Le journal d'accès de l'API remplace les jetons des URL par `HIDDEN`.

Les fichiers sont envoyés par plages d'octets (`Range`, réponse `206`) : la lecture commence sans attendre la fin du téléchargement, et un saut dans la musique ne télécharge pas ce qui précède. Les octets d'une empreinte ne changent jamais : le navigateur peut les garder en cache (`Cache-Control: private, max-age=31536000, immutable`). Toutes les autres réponses portent `Cache-Control: no-store`.

# Protocole de synchronisation

Chaque ligne de la base (musique, playlist, musique d'une playlist) porte une **version de synchronisation** (`sync_version`), tirée d'une séquence commune à chaque écriture. Les lignes supprimées restent sous forme de pierres tombales (`is_deleted`), pour que la suppression atteigne les autres appareils.

Une synchronisation se déroule en deux temps :

1. **Envoi** : l'appareil envoie ses modifications (`POST /sync/changes`), au plus 500 musiques, 500 playlists et 2 000 musiques de playlists par requête. Pour chaque ligne, la modification la plus récente gagne, selon la date à laquelle elle a été faite sur l'appareil (une date dans le futur est ramenée à l'heure du serveur). Les métadonnées d'une musique ne comptent que si le serveur ne la connaît pas encore ; les écoutes (`play_count_delta`, comptées depuis la dernière synchronisation) s'additionnent. Le fichier d'une musique supprimée est supprimé du serveur. Tout est appliqué dans une seule transaction : en cas d'erreur, rien n'est appliqué et l'appareil renvoie ses modifications.
2. **Réception** : l'appareil demande les modifications faites après la dernière version reçue (`GET /sync/changes?since=<curseur>`). La réponse donne au plus `limit` lignes (1 000 par défaut), un `cursor` et `has_more`. Tant que `has_more` est vrai, l'appareil redemande avec `since=<cursor>` ; il garde ensuite le dernier curseur pour la synchronisation suivante. Un nouvel appareil (`since=0`) ne reçoit pas les lignes supprimées.

Aucune modification n'est jamais manquée : les écritures d'un même utilisateur se font l'une après l'autre (verrou consultatif PostgreSQL par utilisateur), donc ses versions augmentent dans l'ordre des validations, et une page est lue dans un seul instantané de la base. Le détail est dans le README de [anthos-database](https://github.com/FloRobart/anthos-database).

Si la réponse d'un envoi se perd et que l'appareil le renvoie, ses écoutes sont comptées deux fois : c'est le seul effet d'un envoi répété, les autres modifications donnant le même résultat.

# Limites

L'API refuse les requêtes qui dépasseraient ce que le serveur peut traiter. Chaque limite se règle dans le fichier `.env` (voir `.env.example`) ; les valeurs par défaut conviennent à une instance qui synchronise les bibliothèques de quelques dizaines d'utilisateurs.

- **Requêtes par adresse IP** : `REQUEST_LIMIT_PER_SECOND` requêtes par seconde en moyenne, comptées sur une fenêtre de `REQUEST_LIMIT_TIME` (10 par seconde sur 30 minutes par défaut). Au-delà, toutes les routes répondent `429`.
- **Envois par utilisateur** : `USER_UPLOAD_LIMIT` envois de fichiers par fenêtre de `USER_UPLOAD_LIMIT_WINDOW` (1 200 par 10 minutes par défaut) et `USER_SYNC_LIMIT` synchronisations par fenêtre de `USER_SYNC_LIMIT_WINDOW` (300 par 10 minutes par défaut), quelles que soient les adresses IP utilisées. Au-delà, ces routes répondent `429` avec `{ "error": "Too many writes, please try again later." }`.
- **Envois et lectures simultanés** : `MAX_CONCURRENT_UPLOADS` envois (4 par défaut) et `MAX_CONCURRENT_STREAMS` lectures (64 par défaut) traités en même temps, pour chaque instance de l'API, dont `MAX_CONCURRENT_UPLOADS_PER_USER` (2) et `MAX_CONCURRENT_STREAMS_PER_USER` (8) au plus pour un même utilisateur. Un utilisateur à sa limite reçoit `429`, et quand toutes les places sont prises la route répond `503`, toujours avec `Retry-After: 1` et avant de lire le corps. Un envoi comme une lecture ne tient que quelques morceaux du fichier en mémoire.
- **Durée d'une requête** : une requête doit être reçue en entier, corps compris, en `REQUEST_TIMEOUT` (15 minutes par défaut, soit environ 5 Mbit/s pour un fichier de 512 Mio). Au-delà, l'API répond `408` et coupe la connexion.
- **Taille d'un fichier** : `MAX_TRACK_FILE_MEBIBYTES` (512 Mio par défaut). Au-delà, l'envoi répond `413` avant de lire le corps. Sans `Content-Length`, il répond `411`.
- **Stockage par utilisateur** : les fichiers d'un utilisateur pèsent au plus `MAX_ACCOUNT_STORAGE_GIBIBYTES` au total (20 Gio par défaut). Un envoi qui ferait dépasser ce quota répond `507`, sans rien modifier ; il est vérifié avant la lecture du corps, puis à nouveau dans la transaction qui enregistre le fichier, pour que deux envois simultanés ne le dépassent pas. Un envoi répond aussi `507` quand le disque n'a plus de place (l'API garde toujours 1 Gio libre). La place nécessaire est au plus le quota multiplié par le nombre de comptes : surveiller l'espace libre reste nécessaire.
- **Corps compressés** : aucune route n'accepte un corps portant un en-tête `Content-Encoding` (`gzip`, `br`, `deflate`...) : quelques kilooctets compressés pourraient occuper toute la mémoire une fois décompressés. Un tel corps répond `415`. Un fichier de musique est déjà compressé : l'envoyer tel quel ne coûte rien. Les réponses JSON, elles, sont compressées quand le client l'accepte (une première synchronisation pèse plusieurs mégaoctets de JSON).
- **Authentification** : un JWT validé par FlorAccess est gardé en cache `AUTH_CACHE_DURATION` (60 secondes par défaut), pour ne pas interroger FlorAccess à chaque requête. Une déconnexion atteint donc l'API au plus 60 secondes plus tard.
- **Base de données** : une requête SQL est annulée au-delà de `DB_STATEMENT_TIMEOUT` (30 secondes par défaut), l'attente d'une connexion du pool échoue au-delà de `DB_CONNECTION_TIMEOUT` (5 secondes par défaut), et une connexion inutilisée est fermée après `DB_IDLE_TIMEOUT` (30 secondes par défaut).

# Technologies utilisées

Anthos API est une application web développée avec les technologies suivantes :

- Langages :
  - [JavaScript (TypeScript)](https://developer.mozilla.org/fr/docs/Web/JavaScript)
- Frameworks et librairies :
  - [ExpressJS](https://www.npmjs.com/package/express)
  - [Zod](https://www.npmjs.com/package/zod)
  - [music-metadata](https://www.npmjs.com/package/music-metadata), pour lire les tags des fichiers
  - [dotenv](https://www.npmjs.com/package/dotenv)
  - [node postgres](https://www.npmjs.com/package/pg)
- Base de données :
  - [PostgreSQL](https://www.postgresql.org/), dans le dépôt [anthos-database](https://github.com/FloRobart/anthos-database)
- Authentification :
  - [FlorAccess](https://github.com/FloRobart/FlorAccess_server)
- Déploiement :
  - [Docker](https://www.docker.com/)

# Installation

## Pour le développement

1. Démarrer la base de données depuis le dépôt [anthos-database](https://github.com/FloRobart/anthos-database). Son `docker-compose.dev.yml` crée le réseau `anthos-net`, que l'API rejoint :

    ```bash
    docker compose -f docker-compose.dev.yml up -d
    ```

2. Démarrer le serveur d'authentification [FlorAccess](https://github.com/FloRobart/FlorAccess_server), à l'adresse donnée par `AUTH_APP_URL` (`http://localhost:26001` par défaut).

3. Cloner ce dépôt et s'y placer :

    ```bash
    git clone https://github.com/FloRobart/anthos-api.git
    ```

    ```bash
    cd anthos-api
    ```

4. Créer le fichier `.env` à partir de `.env.example`. Les variables de développement y ont une valeur par défaut : les modifier seulement si nécessaire (`HOST_UID` et `HOST_GID` : résultats de `id -u` et `id -g`, pour que les fichiers écrits par le conteneur restent modifiables).

    ```bash
    cp .env.example .env
    ```

5. Démarrer l'API. Le conteneur installe les dépendances, puis redémarre le serveur à chaque modification des sources. Les fichiers de musique envoyés sont rangés dans le dossier `storage/`, ignoré par git :

    ```bash
    npm run dev-docker
    ```

6. L'API est accessible à l'adresse `http://localhost:26008`, et sa documentation Swagger à l'adresse `http://localhost:26008/api-docs`.

Les dépendances peuvent aussi être installées sur la machine (`npm install`), pour l'autocomplétion de l'éditeur, le typage et les tests. Vérifier le typage et lancer les tests (sans base de données : elle est simulée) :

```bash
npm run typecheck
```

```bash
npm test
```

## Pour la production

En production, l'API tourne dans l'image `florobart/anthos-api`, publiée sur [Docker Hub](https://hub.docker.com/u/florobart) et GHCR par la CI à chaque release. Le `docker-compose.yml` de ce dépôt la déploie durcie (aucun port publié, système de fichiers en lecture seule hormis le volume des fichiers de musique, utilisateur sans privilège) ; elle n'est joignable qu'à travers le reverse proxy Traefik, par le réseau `anthos-api-net`.

1. Déployer la base de données depuis le dépôt `anthos-database` : ses migrations et le rôle `anthos_api` doivent être en place avant l'API.

2. Créer le fichier `.env` à partir de `.env.example`, avec `DB_USER=anthos_api` : l'API ne se connecte pas avec le propriétaire de la base, mais avec un rôle qui peut seulement lire et écrire les lignes des tables. Renseigner `CORS_ALLOWED_ORIGINS` avec l'adresse de la version web (`https://app.anthos.florobart.fr`).

3. Écrire les secrets, chacun seul dans son fichier. Le dossier `secrets/` n'est jamais commité :
    - `secrets/db_password` : le mot de passe du rôle `anthos_api` (le même que `secrets/api_db_password` de `anthos-database`) ;
    - `secrets/stream_signing_key` : la clé qui signe les jetons de lecture, d'au moins 32 caractères. L'API refuse de démarrer avec une clé plus courte. La changer invalide tous les jetons en cours, que la version web redemande d'elle-même.

    ```bash
    mkdir -p secrets && openssl rand -base64 48 > secrets/stream_signing_key
    ```

4. Récupérer l'image et démarrer :

    ```bash
    docker compose pull
    ```

    ```bash
    docker compose up -d
    ```

Les fichiers de musique sont dans le volume `anthos_track_storage` (nom réglable par `STORAGE_VOLUME_NAME`). Il se sauvegarde avec la base de données : l'un ne va pas sans l'autre. Un dossier de l'hôte peut le remplacer, à condition d'appartenir à l'utilisateur `1800` du conteneur (`chown -R 1800:1800 <dossier>`).

Le conteneur est déclaré en bonne santé quand `GET /health` répond `200`, c'est-à-dire quand l'API joint sa base de données et peut écrire dans son stockage. À l'arrêt (`docker compose up -d` d'une nouvelle version, `docker stop`), l'API n'accepte plus de requête, laisse `SHUTDOWN_TIMEOUT` (25 secondes par défaut) aux requêtes en cours pour se terminer, ferme ses connexions à la base, puis s'arrête. Les fichiers en cours de réception sont effacés au démarrage suivant.

### Réglages de Traefik

Ce dépôt ne porte pas la configuration de Traefik. Trois réglages y comptent pour Anthos :

- **Durée de lecture des requêtes** : Traefik coupe par défaut une requête qui n'est pas reçue en 60 secondes (`respondingTimeouts.readTimeout` du point d'entrée), ce qui couperait l'envoi des gros fichiers. Le porter au moins à `REQUEST_TIMEOUT` (15 minutes) sur le point d'entrée de l'API.
- **Mise en tampon des corps** : un envoi garde une place d'envoi tant que son corps n'est pas reçu. Le middleware [`buffering`](https://doc.traefik.io/traefik/middlewares/http/buffering/) évite qu'un client lent garde une place, mais il doit alors accepter les fichiers de 512 Mio et les écrire sur son disque au-delà de 1 Mio (`maxRequestBodyBytes=537919488`, `memRequestBodyBytes=1048576`). Sans lui, `REQUEST_TIMEOUT` et les limites par utilisateur protègent déjà les places.
- **Journal d'accès** : les URL des lectures portent le jeton de lecture (`?token=`). L'API le masque dans son propre journal ; si Traefik journalise les requêtes, il faut y retirer la chaîne de requête des URL de `/streams/`, ou ne pas les journaliser.

# Auteur

Anthos est un projet open-source développé uniquement par [Floris Robart](https://florobart.github.io/)

# Report de bug et suggestions

Si vous découvrez une erreur, quelle qu'elle soit, cela peut être une faute de frappe ou d'orthographe, une erreur de conception, un bug qui empêche le bon fonctionnement de l'application, ou tout autre problème, merci de me la signaler par mail à l'adresse [florobart.github@gmail.com](mailto:florobart.github@gmail.com). Toutes les erreurs, quelle que soit leur nature ou leur importance, seront traitées le plus rapidement possible.

Si vous avez une **suggestion**, une **idée**, une **amélioration**, ou une **demande de fonctionnalité**, merci de me la communiquer par mail à l'adresse [florobart.github@gmail.com](mailto:florobart.github@gmail.com). Toutes les suggestions, quelle que soit leur nature ou leur importance, seront étudiées et prises en compte dans la mesure du possible.

Pour une faille de sécurité, voir [SECURITY.md](SECURITY.md).

# License

Anthos est un projet open-source sous licence [GNU General Public License v3.0](https://opensource.org/licenses/GPL-3.0). Le texte complet de la licence est dans [COPYING.md](COPYING.md).
