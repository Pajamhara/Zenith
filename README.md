# ☀ Zenith

Suivi personnel de tes **abonnements et contrats** : combien ils te coûtent par mois et par an, quand ils sont prélevés, quand résilier, et combien tu économises. Tout reste **en local** sur ton PC.

Même famille visuelle que Constellation, Astra et Atlas (fond très sombre teinté, une seule couleur d'accent), déclinée en **ambre solaire**.

## Fonctionnalités (v1)

- **Tableau de bord** : coût mensuel et annuel, nombre d'abonnements, économie annuelle grâce aux résiliations, prochains prélèvements (30 jours), coût par catégorie.
- **Alertes « À surveiller »** :
  - **préavis de résiliation** : date limite pour prévenir avant la fin d'un engagement (avec la mention « reconduction automatique sinon »),
  - **fin d'engagement**,
  - **fin d'essai gratuit** et montant du premier prélèvement.
- **Abonnements** : recherche, filtres (catégorie, actifs / résiliés), tri, périodicité libre (mensuel, trimestriel, annuel, tous les 2 ans…), moyen de paiement, lien vers le site de gestion, notes, export CSV (Excel).
- **Historique des tarifs** : un changement de tarif est conservé avec sa date. Les hausses de prix sont repérées (↑ +2 €) et les dépenses passées sont calculées au tarif de l'époque.
- **Résiliation** : l'abonnement passe dans « Résiliés » et son économie annuelle est comptée.
- **Notifications** : Zenith te prévient **avant un prélèvement** (2 jours par défaut), **avant la date limite d'un préavis de résiliation** (7 jours) et **avant la fin d'un essai gratuit** (3 jours). Les délais se règlent dans *Réglages*, qui montre aussi les prochains rappels et permet d'envoyer une notification de test. Chaque rappel n'est envoyé qu'une fois ; au-delà de 3 rappels simultanés, un seul récapitulatif. Zenith doit tourner en arrière-plan (icône de la zone de notification, avec « Lancer au démarrage de l'ordinateur » dans son menu).
- **Échéances** : tous les prélèvements des 12 prochains mois, mois par mois.
- **Statistiques** : dépenses par mois (payé / prévu), par année, par catégorie, abonnements les plus coûteux.
- **Sauvegarder / Restaurer** la base en un clic, icône dans la zone de notification (Ouvrir / Lancer au démarrage / Quitter), mises à jour automatiques via GitHub.

## Comment ça calcule

- Le **coût mensuel** est l'équivalent par mois de chaque abonnement payant (un abonnement annuel de 120 € compte 10 € par mois). Les essais gratuits n'y comptent qu'à partir de leur premier prélèvement.
- Les **dates de prélèvement** se déduisent du premier prélèvement et de la périodicité. Un prélèvement le 31 tombe le dernier jour des mois plus courts.
- Les **dépenses passées** sont recalculées à partir de ces dates et du tarif en vigueur : aucune saisie de paiement n'est nécessaire.

## Installation (développement)

Prérequis : [Node.js 22+](https://nodejs.org).

```bash
npm install
npm start
```

## Données

Stockées dans `%APPDATA%/Zenith/` :

| Fichier | Contenu |
|---|---|
| `zenith.db` (SQLite) | abonnements, historique des tarifs, catégories |
| `config.json` | `theme`, `currency`, `windowWidth`, `windowHeight`, `closeToTray` |

## Publier une version

Rien à modifier dans `package.json` : **la version est déduite du tag**.

```bash
git tag v1.0.0
git push origin v1.0.0
```

(ou crée une release depuis l'interface GitHub). Le workflow `.github/workflows/release.yml` construit Windows, macOS et Linux en parallèle.

| Système | Fichiers |
|---|---|
| Windows | `.exe` (installeur, x64) et `.msi` (x64) |
| macOS | `.dmg` (Intel x64 et Apple Silicon arm64) |
| Linux | `.AppImage`, `.deb` et `.rpm` (x64) |

Les `*.blockmap` permettent des mises à jour différentielles et les `latest*.yml` indiquent la dernière version : ne pas les supprimer.

- **macOS** : application non signée. Premier lancement : clic droit, Ouvrir ; si macOS affiche « endommagée » : `xattr -cr /Applications/Zenith.app`. Pas de mise à jour automatique : Zenith ouvre la page de la release.
- **Windows** : les `.msi` ne gèrent pas les mises à jour automatiques ; l'exécutable n'est pas signé (avertissement SmartScreen possible).
- **Linux** : la fermeture en arrière-plan est désactivée par défaut.

## Personnaliser les couleurs

Toute la palette est dans `src/renderer/styles/theme.css` (sombre et clair). Les catégories par défaut sont dans `src/main/db.js`.

## Idées pour la suite

Factures et contrats joints (PDF), partage d'un abonnement entre plusieurs personnes (part de chacun), devises multiples, détection des doublons ou des abonnements peu utilisés, import CSV depuis un relevé bancaire.

## Licence

MIT
