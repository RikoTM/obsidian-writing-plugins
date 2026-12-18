# Writing Review

Open a draft in Obsidian’s desktop editor and select a passage, or leave the selection empty to review the whole note. After a writing session, leave Writing Focus and open the command palette with `Ctrl+P` or `Cmd+P`. Search for **Writing Review**. Each command can have its own shortcut under **Settings → Hotkeys**.

| Command | What it checks |
| --- | --- |
| Check spelling and grammar | English spelling, punctuation, agreement, repeated words and other usage issues. Runs offline with [Harper](https://writewithharper.com/docs/harperjs). |
| Run editorial pass | Six wordy phrases, sentences of 35 words or more, and consecutive sentences that start with the same two words. Runs offline. |
| Review with AI | Line edits based on your editorial brief. Use a chat subscription by copying the prompt, or configure a compatible server. |

## Review a draft

Each suggestion highlights the original passage. Choose an alternative, edit the replacement yourself, or clear the field for a deletion. **Accept** queues the edit. **Skip** keeps the original and removes any earlier approval for that suggestion. **Back** revisits an earlier decision.

Choose **Finish** to see the accepted edits so far. **Apply edits** writes the batch in one undoable operation. Closing the dialog discards pending decisions. If the draft changed during review, run the command again on the new text.

The plugin masks common Markdown constructs such as YAML frontmatter, fenced code blocks, inline code, comments, URLs and wiki links. Check the preview for complex formatting. Add names and invented words to **Settings → Writing Review → Personal dictionary**, one per line.

## Optional AI review

The two offline passes work immediately. AI review sends a request only when you select **Send for review**. Expand **Preview prompt and draft** to see the text included.

- **Chat subscription or agent** — Choose **Copy prompt**, paste it into your chat, then paste the JSON response back into the dialog and select **Review pasted edits**.
- **Self-hosted model** — With a local [Ollama server](https://docs.ollama.com/api/openai-compatibility) running, enter the exact installed model name in **Settings → Writing Review → Model**. The default URL is `http://127.0.0.1:11434/v1/chat/completions`.
- **Hosted service or agent gateway** — Enter its full HTTPS Chat Completions URL and model ID. Select a bearer key in Obsidian’s [Secret storage](https://docs.obsidian.md/plugins/guides/secret-storage) if required. Check the displayed destination before sending.

The editable brief controls the focus of AI feedback. For example, try “Flag only places where the narrator explains what the dialogue already shows.” Each proposed change needs a unique, exact quote from the reviewed passage. Ambiguous or missing quotes are skipped. For long chapters, select a scene that fits the model’s context window.

## Install or update

Requires desktop Obsidian 1.11.4 or newer. From the repository root, with Node.js and npm installed, run the following in PowerShell.

```powershell
.\plugins\writing-review\install.ps1 -VaultPath 'C:\Path\To\Your Vault'
```

Reload Obsidian and enable **Writing Review** under **Settings → Community plugins**. For later updates, add `-Reload` with [Obsidian CLI](https://obsidian.md/help/cli) enabled. Use `-SkipBuild` to reuse an existing build, or `-ConfigFolder` to specify a custom configuration folder.

For a manual installation, run `npm ci` and `npm run build` in this folder. Copy `main.js`, `manifest.json`, and `styles.css` to `.obsidian/plugins/writing-review/` inside your vault.

## License

The plugin code uses the [MIT license](../../LICENSE). The compiled bundle includes Harper under Apache-2.0 and fflate under MIT, along with their license texts.
