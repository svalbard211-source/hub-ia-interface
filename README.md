# AI Hub Extras

**English** · [Français](README.fr.md)

Turn [Ferdium](https://github.com/ferdium/ferdium-app) into a workspace for your AI chats: Claude, ChatGPT, Gemini, Le Chat and others side by side, in one window.

AI Hub Extras is a small add-on pack. It does not replace Ferdium and does not need any account or API key: it only changes how the window behaves.

![Two apps side by side, and a link opened in a floating window](docs/split-and-floating-link.png)

## What you get

- **AI tabs in one group.** On first start, your AI apps are gathered in an "AI" group ("IA" in French) at the top of the sidebar. An AI app you add later joins that group. Drag an icon onto another one to make your own groups, click a group to fold it, double-click to rename it.
- **Split screen, your way.** Click the split screen button to see your chosen apps side by side. The small arrow on that button (or a right-click) opens a list where you tick the apps to show. Ctrl+click an icon in the sidebar to show it next to the current app; in split screen, Ctrl+click adds or removes an app.
- **Links in floating windows.** A link you click in an app no longer throws you into your web browser. A link to the same site opens in the app itself. Other links open in a window over the screen, away from where you clicked, and keeps the logins of the app you clicked in. Move it by its top bar, resize it by its edges, drop it on a side of the screen to snap it there. The ↗ button sends the page to your usual browser.
- **Ctrl+Tab between screens**, like Alt+Tab on Windows. A quick Ctrl+Tab goes back to the previous screen. Keep Ctrl pressed to see a grid of your recent screens with previews, then press Tab or click to choose.
- **Back and forward** arrows to move between the screens you visited.
- **Each app reopens where you left it** (same conversation), after a restart.

![Ctrl+Tab shows your recent screens](docs/ctrl-tab.png)

*The screenshots use demo pages, so no account is shown.*

## Install

You need Ferdium 7 installed ([download](https://ferdium.org/download)). Tested with Ferdium 7.2.3.

### Windows

1. [Download this pack as a ZIP](../../archive/refs/heads/main.zip) and unzip it.
2. Double-click **`install.cmd`**.

That's it: Ferdium closes, the pack is added, and Ferdium opens again. Nothing else to install.

- Windows may show a security warning, because the file comes from a downloaded ZIP. Click **More info**, then **Run anyway** (or **Run**).
- If Ferdium is installed for all users (in `Program Files`), the installer needs administrator rights: Windows asks for them, click **Yes**.
- If Ferdium is in an unusual folder, run in a command prompt: `install.cmd -FerdiumPath "D:\Apps\Ferdium"` (the folder that contains `Ferdium.exe`, with no `\` at the end).

### Linux

You need `python3` (already there on most systems). Close Ferdium, then in the unzipped folder:

```sh
./install.sh                 # looks in /opt/Ferdium and other usual places
./install.sh /path/to/Ferdium  # or give the folder that contains the "ferdium" program
```

Use `sudo` if Ferdium is in a system folder such as `/opt` (`.deb` and `.rpm` installs). Then restart Ferdium.

The AppImage, Snap and Flatpak versions cannot be changed: use the `.tar.gz`, `.deb` or `.rpm` version.

macOS is not supported yet.

## Remove

Windows: double-click **`uninstall.cmd`**. Linux: `./uninstall.sh`, with `sudo` and the same folder as for the install if you needed them then (for example `sudo ./uninstall.sh /opt/Ferdium`).
Ferdium's original files are put back exactly as they were. If Ferdium was updated since the install, its new files are kept: only the extras and the old backups are removed.
The pack's settings stay in Ferdium's local storage. They do nothing without the pack.

## After a Ferdium update

An update replaces Ferdium's files, so the extras stop showing. Run the installer again. To avoid this, you can turn off automatic updates in Ferdium's settings.

## Settings

Everything works without settings. A few options: in Ferdium, press **Ctrl+Alt+I** to open the developer tools, go to the **Console** tab, type the line, then restart Ferdium.

| What | Line to type |
| --- | --- |
| Send links to your web browser, as before | `localStorage.setItem('hx-links', '"browser"')` |
| Do not reopen apps on their last page (saved addresses are also forgotten) | `localStorage.setItem('hx-restore', 'false')` |
| Force the language (en or fr) | `localStorage.setItem('hx-lang', '"en"')` |

## How it works

The installer keeps a copy of Ferdium's `app.asar`, then adds a single line to the `index.html` file inside it. That line loads the files of the `extras` folder, copied to `resources/hub-extras`. The file keeps its exact size and the integrity checks are updated, so Ferdium starts normally. On Windows, `Ferdium.exe` also holds an integrity hash of `app.asar`: the installer updates it too, and keeps a copy of the original `Ferdium.exe`. All the code is plain JavaScript you can read in [`extras/`](extras).

The pack sends nothing anywhere. It stores its layout, its settings and the last address of each app (to reopen it there) in Ferdium's own local storage, on your computer. The `hx-restore` setting above stops keeping addresses and forgets the saved ones.

## License

Apache License 2.0, see [LICENSE](LICENSE) and [NOTICE](NOTICE).
This is an unofficial add-on: it is not made, endorsed or supported by the Ferdium project.
