# Writing Focus for Obsidian

Writing Focus puts the current Markdown note in fullscreen in the desktop Obsidian app. It centers the text and hides the sidebars, ribbon, tab bar, status bar, note header, other splits, and spellcheck underlines. Your note stays in its current editor or reading mode.

## Install

From the repository root in PowerShell, run the installer with the path to a vault you have already opened in Obsidian.

```powershell
.\plugins\writing-focus\install.ps1 -VaultPath 'C:\Path\To\Your Vault'
```

The installer builds the plugin with Node.js and npm, then copies the three plugin files into `.obsidian/plugins/writing-focus`. Add `-ConfigFolder '.my-obsidian'` if the vault uses a custom configuration folder, or `-SkipBuild` to install a build you already have. Rerun the same command to update an existing installation.

Reload Obsidian and enable **Writing Focus** under **Settings → Community plugins**. For a manual install, run `npm ci` and `npm run build` from `plugins/writing-focus`, then copy `main.js`, `manifest.json`, and `styles.css` into the same vault plugin folder.

### Reload automatically after a local update

With Obsidian open and Writing Focus enabled in the target vault, add `-Reload` to update the files and reload the plugin in one command.

```powershell
.\plugins\writing-focus\install.ps1 -VaultPath 'C:\Path\To\Your Vault' -Reload
```

The reload uses Obsidian CLI. Install Obsidian with installer version 1.12.7 or later, enable **Command line interface** under **Settings → General**, follow the registration prompt, then reopen PowerShell. [Obsidian CLI setup](https://obsidian.md/help/cli)

### Install from a hosted release

For installation and updates inside Obsidian, use a dedicated GitHub release repository for Writing Focus. Keep the source in this multi-plugin repository and attach the three built files individually to a GitHub release tagged with the manifest version, currently `1.0.0`. In Obsidian, install BRAT and add the release repository through **BRAT: Add a beta plugin for testing**. For a private repository, configure BRAT with a fine-grained GitHub token scoped to that repository with read-only Contents access. [BRAT developer guide](https://github.com/TfTHacker/obsidian42-brat/blob/main/BRAT-DEVELOPER-GUIDE.md)

## Use

1. In **Settings → Hotkeys**, search for **Writing Focus: Toggle focus mode** and assign a shortcut.
2. Open a Markdown note in the main window. Use the shortcut or run the command from the command palette.
3. Use the same shortcut or press `Esc` to return to your workspace. If you switch to another Markdown note through the quick switcher, focus follows it. Switching away from Markdown exits focus mode.

### Timer and word counts

Choose which displays appear under **Settings → Writing Focus**. All three start hidden and can be toggled independently from the command palette. Obsidian remembers your choices for this vault.

| Command | What it does |
| --- | --- |
| Toggle session timer | Show or hide elapsed time. The timer starts when you enter focus mode. |
| Pause or resume session timer | Stop or restart the clock from the displayed time. You can also click the timer. |
| Toggle word count | Show or hide the active note’s total word count. |
| Toggle session word count | Show or hide the words added across notes in this session. |

Assign shortcuts under **Settings → Hotkeys**. Hiding the timer preserves its running or paused state. Both word counts keep tracking edits while the timer is paused. Exiting focus mode resets the session.

The session counter compares each word’s frequency with its frequency when you first opened that note during the session. It counts additional occurrences, including pasted words. Removing new words or undoing an insertion reduces the count. Deleting unrelated pre-existing text, moving words within a note, and changing capitalization leave it alone. Both counters exclude YAML frontmatter.
