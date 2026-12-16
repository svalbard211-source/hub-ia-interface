# AI Hub Extras

[English](README.md) · **Français**

Transformez [Ferdium](https://github.com/ferdium/ferdium-app) en espace de travail pour vos IA : Claude, ChatGPT, Gemini, Le Chat et d'autres côte à côte, dans une seule fenêtre.

AI Hub Extras est un petit module complémentaire. Il ne remplace pas Ferdium et ne demande ni compte ni clé API : il change seulement le fonctionnement de la fenêtre.

![Deux applis côte à côte, et un lien ouvert dans une fenêtre flottante](docs/split-and-floating-link.png)

## Ce que ça apporte

- **Les onglets IA dans un groupe.** Au premier démarrage, vos applis d'IA sont réunies dans un groupe « IA », en haut de la barre latérale. Une appli d'IA ajoutée plus tard rejoint ce groupe. Glissez une icône sur une autre pour créer vos propres groupes. Cliquez sur un groupe pour le replier, double-cliquez pour le renommer.
- **L'écran partagé à votre façon.** Le bouton « écran partagé » affiche côte à côte les applis choisies. La petite flèche sur ce bouton (ou un clic droit) ouvre une liste : cochez les applis à afficher. Ctrl+clic sur une icône de la barre l'affiche à côté de l'appli ouverte. En écran partagé, Ctrl+clic ajoute ou retire une appli.
- **Les liens dans des fenêtres flottantes.** Un lien cliqué dans une appli ne vous envoie plus dans votre navigateur. Un lien vers le même site s'ouvre dans l'appli elle-même. Les autres liens s'ouvrent dans une fenêtre par-dessus l'écran, à l'écart de l'endroit du clic, avec les connexions de l'appli d'où il vient. On la déplace par sa barre du haut. On la redimensionne par ses bords. On l'aimante sur un bord de l'écran en l'y déposant. Le bouton ↗ envoie la page dans votre navigateur habituel.
- **Ctrl+Tab entre les écrans**, comme Alt+Tab sous Windows. Un Ctrl+Tab rapide revient à l'écran d'avant. Gardez Ctrl appuyé : une grille montre vos écrans récents avec un aperçu. Appuyez sur Tab ou cliquez pour choisir.
- **Des flèches Précédent et Suivant** pour revenir aux écrans déjà vus.
- **Chaque appli rouvre là où vous l'aviez laissée** (même conversation), après un redémarrage.

![Ctrl+Tab montre vos écrans récents](docs/ctrl-tab.png)

*Les captures utilisent des pages de démonstration : aucun compte n'y apparaît.*

## Installer

Il faut Ferdium 7 ([téléchargement](https://ferdium.org/download)). Testé avec Ferdium 7.2.3.

### Windows

1. [Téléchargez ce pack en ZIP](../../archive/refs/heads/main.zip) et décompressez-le.
2. Double-cliquez sur **`install.cmd`**.

C'est tout : Ferdium se ferme, le pack est ajouté, puis Ferdium se rouvre. Rien d'autre à installer.

- Windows peut afficher un avertissement de sécurité, car le fichier vient d'un ZIP téléchargé. Cliquez sur **Informations complémentaires**, puis **Exécuter quand même** (ou **Exécuter**).
- Si Ferdium est installé pour tous les utilisateurs (dans `Program Files`), l'installateur a besoin des droits administrateur : Windows les demande, cliquez sur **Oui**.
- Si Ferdium est dans un dossier inhabituel, lancez dans une invite de commandes : `install.cmd -FerdiumPath "D:\Apps\Ferdium"` (le dossier qui contient `Ferdium.exe`, sans `\` à la fin).

### Linux

Il faut `python3` (déjà présent sur la plupart des systèmes). Fermez Ferdium, puis dans le dossier décompressé :

```sh
./install.sh                       # cherche dans /opt/Ferdium et les autres endroits habituels
./install.sh /chemin/vers/Ferdium  # ou donnez le dossier qui contient le programme « ferdium »
```

Utilisez `sudo` si Ferdium est dans un dossier système comme `/opt` (installations `.deb` et `.rpm`). Redémarrez ensuite Ferdium.

Les versions AppImage, Snap et Flatpak ne peuvent pas être modifiées : prenez la version `.tar.gz`, `.deb` ou `.rpm`.

macOS n'est pas encore pris en charge.

## Désinstaller

Windows : double-cliquez sur **`uninstall.cmd`**. Linux : `./uninstall.sh`, avec `sudo` et le même dossier que pour l'installation si vous en aviez eu besoin (par exemple `sudo ./uninstall.sh /opt/Ferdium`).
Les fichiers d'origine de Ferdium sont remis exactement comme avant. Si Ferdium a été mis à jour depuis l'installation, ses nouveaux fichiers sont gardés : seuls le pack et les anciennes copies sont supprimés.
Les réglages du pack restent dans le stockage local de Ferdium. Sans le pack, ils ne font rien.

## Après une mise à jour de Ferdium

Une mise à jour remplace les fichiers de Ferdium, donc les ajouts disparaissent. Relancez l'installateur. Pour l'éviter, vous pouvez couper les mises à jour automatiques dans les Paramètres de Ferdium.

## Réglages

Tout fonctionne sans réglage. Quelques options : dans Ferdium, appuyez sur **Ctrl+Alt+I** pour ouvrir les outils de développement. Allez dans l'onglet **Console**, tapez la ligne, puis redémarrez Ferdium.

| Quoi | Ligne à taper |
| --- | --- |
| Envoyer les liens dans votre navigateur, comme avant | `localStorage.setItem('hx-links', '"browser"')` |
| Ne pas rouvrir les applis sur leur dernière page (les adresses gardées sont aussi oubliées) | `localStorage.setItem('hx-restore', 'false')` |
| Forcer la langue (en ou fr) | `localStorage.setItem('hx-lang', '"fr"')` |

## Comment ça marche

L'installateur garde une copie du fichier `app.asar` de Ferdium, puis ajoute une seule ligne au fichier `index.html` qu'il contient. Cette ligne charge les fichiers du dossier `extras`, copiés dans `resources/hub-extras`. Le fichier garde exactement la même taille et les contrôles d'intégrité sont mis à jour : Ferdium démarre normalement. Sous Windows, `Ferdium.exe` contient aussi une empreinte de `app.asar` : l'installateur la met à jour, et garde une copie du `Ferdium.exe` d'origine. Tout le code est du JavaScript simple, lisible dans [`extras/`](extras).

Le pack n'envoie rien nulle part. Il garde sa disposition, ses réglages et la dernière adresse de chaque appli (pour la rouvrir au même endroit) dans le stockage local de Ferdium, sur votre ordinateur. Le réglage `hx-restore` ci-dessus empêche de garder les adresses et oublie celles déjà gardées.

## Licence

Licence Apache 2.0, voir [LICENSE](LICENSE) et [NOTICE](NOTICE).
Ce module n'est pas officiel : il n'est ni fait, ni approuvé, ni pris en charge par le projet Ferdium.
