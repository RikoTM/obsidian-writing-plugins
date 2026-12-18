import { App, MarkdownView, Modal, Notice, requestUrl } from "obsidian";
import { endpointUrl, makePrompt, parseEdits, type ReviewSettings } from "./ai";
import { editorialPass, overlaps, prose, reviewable, type Edit } from "./review";

declare const PROOFREADER_SOURCE: string;
export type Pass = "proofread" | "editorial" | "ai";

export class ReviewModal extends Modal {
  private readonly snapshot: string;
  private readonly start: number;
  private readonly raw: string;
  private readonly masked: string;
  private readonly path: string;
  private readonly scopeLabel: string;
  private readonly editor;
  private worker?: Worker;
  private closed = false;
  private edits: Edit[] = [];
  private accepted = new Map<Edit, string>();
  private index = 0;

  constructor(
    app: App,
    private readonly view: MarkdownView,
    private readonly pass: Pass,
    private readonly settings: ReviewSettings,
    private readonly finished: () => void,
  ) {
    super(app);
    this.editor = view.editor;
    this.snapshot = this.editor.getValue();
    this.path = view.file!.path;
    const selected = this.editor.somethingSelected();
    this.start = selected ? this.editor.posToOffset(this.editor.getCursor("from")) : 0;
    const end = selected ? this.editor.posToOffset(this.editor.getCursor("to")) : this.snapshot.length;
    this.raw = this.snapshot.slice(this.start, end);
    this.masked = prose(this.snapshot).slice(this.start, end);
    this.scopeLabel = selected ? "Selection" : "Whole note";
    this.modalEl.addClass("writing-review");
    this.setTitle({ proofread: "Spelling and grammar", editorial: "Editorial pass", ai: "AI review" }[pass]);
  }

  onOpen() {
    if (!this.masked.trim()) {
      this.message("No prose found. Select some writing and try again.");
    } else if (this.pass === "proofread") {
      this.proofread();
    } else if (this.pass === "editorial") {
      this.begin(editorialPass(this.masked));
    } else {
      this.aiReview();
    }
  }

  onClose() {
    this.closed = true;
    this.worker?.terminate();
    this.finished();
  }

  private header(status: string) {
    this.contentEl.empty();
    const bar = this.contentEl.createDiv("wr-meta");
    bar.createSpan({ text: this.scopeLabel });
    bar.createSpan({ text: status });
  }

  private button(parent: HTMLElement, label: string, action: () => void, primary = false) {
    const button = parent.createEl("button", { text: label });
    button.onclick = action;
    if (primary) button.addClass("mod-cta");
    return button;
  }

  private message(text: string) {
    this.contentEl.empty();
    this.contentEl.createEl("p", { text });
    this.button(this.contentEl, "Close", () => this.close());
  }

  private proofread() {
    this.message("Checking spelling and grammar on this device…");
    const url = URL.createObjectURL(new Blob([PROOFREADER_SOURCE], { type: "text/javascript" }));
    try {
      const worker = this.worker = new Worker(url);
      worker.onerror = () => {
        worker.terminate();
        this.message("Could not start the offline proofreader. Rebuild or reinstall Writing Review.");
      };
      worker.onmessage = ({ data }) => {
        worker.terminate();
        if (this.closed) return;
        if (data.error) this.message(data.error);
        else this.begin(data.edits);
      };
      const words = this.settings.words.split(/\r?\n/).map(word => word.trim()).filter(Boolean);
      worker.postMessage({ text: this.masked, words });
    } catch {
      this.message("Could not load the offline proofreader.");
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  private aiReview() {
    const { settings, contentEl } = this;
    this.header(`${this.masked.trim().split(/\s+/).length} words`);
    const prompt = makePrompt(this.masked, settings.brief);
    const details = contentEl.createEl("details");
    details.createEl("summary", { text: "Preview prompt and draft" });
    details.createDiv({ cls: "wr-context", text: prompt });
    if (settings.model) {
      contentEl.createEl("p", {
        text: `Send this prompt to ${settings.model} at ${settings.endpoint}${settings.secret ? " using secret “" + settings.secret + "”" : ""}?`,
      });
      const send = this.button(contentEl, "Send for review", async () => {
        send.disabled = true;
        send.setText("Waiting for reply…");
        try {
          const url = endpointUrl(settings.endpoint);
          const headers: Record<string, string> = {};
          if (settings.secret) {
            const key = this.app.secretStorage.getSecret(settings.secret);
            if (!key) throw new Error("Select a valid API key in Writing Review settings.");
            headers.Authorization = `Bearer ${key}`;
          }
          const response = await requestUrl({
            url, method: "POST", headers, contentType: "application/json", throw: false,
            body: JSON.stringify({ model: settings.model, messages: [{ role: "user", content: prompt }] }),
          });
          if (this.closed || !send.isConnected) return;
          if (response.status !== 200) throw new Error(`Request failed (HTTP ${response.status}). Check the endpoint, model and credentials.`);
          const reply = response.json?.choices?.[0]?.message?.content;
          if (typeof reply !== "string") throw new Error("Expected a Chat Completions reply.");
          this.begin(parseEdits(reply, this.masked));
        } catch (error) {
          if (!this.closed && send.isConnected) {
            new Notice(error instanceof Error ? error.message : "The server did not return a review.");
          }
        } finally {
          send.disabled = false;
          send.setText("Send for review");
        }
      }, true);
    }
    contentEl.createEl("p", { text: "To use a chat subscription, copy the prompt into your chat and paste the JSON reply below." });
    this.button(contentEl, "Copy prompt", async () => {
      try {
        await navigator.clipboard.writeText(prompt);
        new Notice("Prompt and draft copied.");
      } catch {
        new Notice("Clipboard unavailable. Copy the text from the preview.");
      }
    });
    const input = contentEl.createEl("textarea", { placeholder: "Paste the JSON reply" });
    input.setAttribute("aria-label", "AI reply");
    this.button(contentEl, "Review pasted edits", () => {
      try {
        this.begin(parseEdits(input.value, this.masked));
      } catch (error) {
        new Notice((error as Error).message);
      }
    });
  }

  private begin(edits: Edit[]) {
    this.edits = reviewable(edits, this.raw, this.masked);
    if (!this.edits.length) {
      this.message("No suggestions for this passage.");
      return;
    }
    this.showEdit(0);
  }

  private showEdit(index: number) {
    if (index === this.edits.length) return this.summary();
    this.index = index;
    const edit = this.edits[index];
    const { start, end, choices } = edit;
    const original = this.raw.slice(start, end);
    this.header(`${index + 1} of ${this.edits.length} · ${this.accepted.size} accepted`);
    const { contentEl } = this;
    contentEl.createEl("progress", { attr: { value: String(index + 1), max: String(this.edits.length) } });
    contentEl.createEl("h3", { text: edit.kind });
    const context = contentEl.createDiv("wr-context");
    context.appendText((start > 120 ? "…" : "") + this.raw.slice(Math.max(0, start - 120), start));
    context.createEl("mark", { text: original });
    context.appendText(this.raw.slice(end, end + 120) + (end + 120 < this.raw.length ? "…" : ""));
    contentEl.createEl("p", { text: edit.reason });

    const label = contentEl.createEl("label", { text: choices.length ? "Replacement" : "Your revision" });
    const input = label.createEl("textarea");
    input.value = this.accepted.get(edit) ?? choices[0] ?? original;
    if (choices.length > 1) {
      const alternatives = contentEl.createDiv("wr-actions");
      for (const choice of choices) {
        this.button(alternatives, choice || "Delete", () => {
          input.value = choice;
          updateLabel();
        });
      }
    }

    const actions = contentEl.createDiv("wr-actions");
    if (index > 0) this.button(actions, "Back", () => this.showEdit(index - 1));
    this.button(actions, "Finish", () => this.summary());
    this.button(actions, "Skip", () => {
      this.accepted.delete(edit);
      this.showEdit(index + 1);
    });
    const accept = this.button(actions, "Accept", () => {
      const conflict = [...this.accepted.keys()].find(other => other !== edit && overlaps(edit, other));
      if (conflict) {
        new Notice(`Overlaps accepted suggestion ${this.edits.indexOf(conflict) + 1}. Skip one of these edits.`);
        return;
      }
      this.accepted.set(edit, input.value);
      this.showEdit(index + 1);
    }, true);
    const updateLabel = () => {
      accept.disabled = input.value === original;
      accept.setText(input.value ? "Accept" : "Accept deletion");
    };
    input.oninput = updateLabel;
    updateLabel();
  }

  private summary() {
    this.header(`${this.accepted.size} accepted`);
    const { contentEl } = this;
    if (!this.accepted.size) contentEl.createEl("p", { text: "No edits selected." });
    const list = contentEl.createDiv("wr-list");
    for (const [index, edit] of this.edits.entries()) {
      const replacement = this.accepted.get(edit);
      if (replacement === undefined) continue;
      const row = list.createDiv("wr-change");
      row.createEl("del", { text: this.raw.slice(edit.start, edit.end) });
      row.createEl("ins", { text: replacement || "(delete)" });
      this.button(row, "Revisit", () => this.showEdit(index));
    }
    const actions = contentEl.createDiv("wr-actions");
    this.button(actions, "Back", () => this.showEdit(this.index));
    this.button(actions, this.accepted.size ? "Discard" : "Close", () => this.close());
    if (this.accepted.size) this.button(actions, "Apply edits", () => this.apply(), true);
  }

  private apply() {
    const { view, editor } = this;
    if (this.app.workspace.getActiveViewOfType(MarkdownView) !== view ||
        view.file?.path !== this.path || view.getMode() !== "source" || view.editor !== editor ||
        editor.getValue() !== this.snapshot) {
      new Notice("The draft changed during review. Reopen the current draft and run the pass again.");
      return;
    }
    const changes = this.edits.filter(edit => this.accepted.has(edit)).map(edit => ({
      from: editor.offsetToPos(this.start + edit.start),
      to: editor.offsetToPos(this.start + edit.end),
      text: this.accepted.get(edit)!,
    }));
    editor.transaction({ changes });
    this.close();
    new Notice(`Applied ${changes.length} ${changes.length === 1 ? "edit" : "edits"}.`);
  }
}
