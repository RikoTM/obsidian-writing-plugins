import {
  App, MarkdownView, Notice, Plugin, PluginSettingTab, SecretComponent, Setting,
} from "obsidian";
import { defaultSettings, type ReviewSettings } from "./ai";
import { ReviewModal, type Pass } from "./modal";

export default class WritingReview extends Plugin {
  settings: ReviewSettings = { ...defaultSettings };
  private review?: ReviewModal;

  async onload() {
    this.settings = { ...defaultSettings, ...await this.loadData() };
    this.addSettingTab(new ReviewSettingsTab(this.app, this));
    const passes: Record<Pass, string> = {
      proofread: "Check spelling and grammar",
      editorial: "Run editorial pass",
      ai: "Review with AI",
    };
    for (const [id, name] of Object.entries(passes)) {
      this.addCommand({
        id, name,
        editorCallback: (editor, view) => {
          if (!(view instanceof MarkdownView) || view.getMode() !== "source" || !view.file) {
            new Notice("Open a Markdown note in editing mode.");
            return;
          }
          if (editor.listSelections().length !== 1) {
            new Notice("Select a single passage or clear the selections to review the whole note.");
            return;
          }
          if (this.review) return;
          this.review = new ReviewModal(this.app, view, id as Pass, { ...this.settings }, () => {
            this.review = undefined;
          });
          this.review.open();
        },
      });
    }
  }

  onunload() {
    this.review?.close();
  }
}

class ReviewSettingsTab extends PluginSettingTab {
  constructor(app: App, private readonly plugin: WritingReview) {
    super(app, plugin);
  }

  display() {
    const { containerEl, plugin } = this;
    containerEl.empty();
    const settings = plugin.settings;
    const save = (key: keyof ReviewSettings, value: string) => {
      settings[key] = value;
      return plugin.saveData(settings);
    };
    new Setting(containerEl)
      .setName("Personal dictionary")
      .setDesc("Add names and specialized words for offline proofreading, one per line.")
      .addTextArea(input => input.setValue(settings.words).onChange(value => save("words", value)));

    new Setting(containerEl).setName("Optional AI review").setHeading();
    new Setting(containerEl)
      .setName("Editorial brief")
      .setDesc("Describe the voice, audience or editing priorities for AI suggestions.")
      .addTextArea(input => input.setValue(settings.brief).onChange(value => save("brief", value)));
    new Setting(containerEl)
      .setName("Chat completions endpoint")
      .setDesc("Use the full URL for a local or hosted OpenAI-compatible server.")
      .addText(input => input.setValue(settings.endpoint).onChange(value => save("endpoint", value.trim())));
    new Setting(containerEl)
      .setName("Model")
      .setDesc("Enter the model ID from your server to enable direct requests.")
      .addText(input => input.setValue(settings.model).onChange(value => save("model", value.trim())));
    new Setting(containerEl)
      .setName("API key")
      .setDesc("Optional. Choose a secret for this endpoint.")
      .addComponent(el => new SecretComponent(this.app, el)
        .setValue(settings.secret).onChange(value => save("secret", value ?? "")));
  }
}
