import { MarkdownView, Notice, Plugin, PluginSettingTab, Setting } from "obsidian";
import { FocusStats, type StatsSettings } from "./stats";

const FOCUS_CLASS = "writing-focus-active";
const LEAF_CLASS = "writing-focus-leaf";

interface FocusSession {
  leaf: HTMLElement;
  requestedFullscreen: boolean;
  stats: FocusStats;
}

interface DesktopWindow {
  isFullScreen(): boolean;
  setFullScreen(fullscreen: boolean): void;
  on(event: "leave-full-screen", listener: () => void): void;
  removeListener(event: "leave-full-screen", listener: () => void): void;
}

declare const require: (module: "@electron/remote") => { getCurrentWindow(): DesktopWindow };

export default class WritingFocusPlugin extends Plugin {
  private session: FocusSession | null = null;
  private desktopWindow: DesktopWindow | null = null;
  settings: StatsSettings = { timer: false, wordCount: false, sessionWordCount: false };

  async onload(): Promise<void> {
    this.settings = { ...this.settings, ...await this.loadData() };
    this.addSettingTab(new FocusSettingsTab(this));
    this.addCommand({
      id: "toggle-timer",
      name: "Toggle session timer",
      callback: () => this.setDisplay("timer", !this.settings.timer),
    });
    this.addCommand({
      id: "toggle-word-count",
      name: "Toggle word count",
      callback: () => this.setDisplay("wordCount", !this.settings.wordCount),
    });
    this.addCommand({
      id: "toggle-session-word-count",
      name: "Toggle session word count",
      callback: () => this.setDisplay("sessionWordCount", !this.settings.sessionWordCount),
    });
    this.addCommand({
      id: "pause-resume-timer",
      name: "Pause or resume session timer",
      checkCallback: (checking) => {
        if (!this.session) return false;
        if (!checking) this.session.stats.togglePause();
        return true;
      },
    });

    try {
      this.desktopWindow = require("@electron/remote").getCurrentWindow();
    } catch (error) {
      console.error("Writing Focus could not access the desktop window", error);
    }

    this.addCommand({
      id: "toggle",
      name: "Toggle focus mode",
      callback: () => {
        if (this.session) {
          this.exit();
        } else {
          this.enter();
        }
      },
    });

    const followActiveNote = () => this.followActiveNote();
    this.registerEvent(this.app.workspace.on("active-leaf-change", followActiveNote));
    this.registerEvent(this.app.workspace.on("layout-change", followActiveNote));
    this.registerEvent(this.app.workspace.on("file-open", followActiveNote));
    this.registerEvent(this.app.workspace.on("editor-change", (editor) => {
      this.session?.stats.onEdit(editor);
    }));
    this.registerDomEvent(window, "keydown", (event) => {
      if (event.key !== "Escape" || event.defaultPrevented || event.isComposing || !this.session) return;
      const target = event.target;
      if (target !== document.body && !(target instanceof Node && this.session.leaf.contains(target))) return;
      if (document.fullscreenElement || document.querySelector(".modal-container, .menu, .suggestion-container, .cm-tooltip-autocomplete")) return;
      event.preventDefault();
      event.stopPropagation();
      this.exit();
    }, { capture: true });

    const desktopWindow = this.desktopWindow;
    if (desktopWindow) {
      const restoreWorkspace = () => {
        if (!desktopWindow.isFullScreen()) this.clearFocus();
      };
      desktopWindow.on("leave-full-screen", restoreWorkspace);
      this.register(() => desktopWindow.removeListener("leave-full-screen", restoreWorkspace));
    }
  }

  onunload(): void {
    this.exit();
  }

  async setDisplay(key: keyof StatsSettings, enabled: boolean) {
    this.settings[key] = enabled;
    this.session?.stats.render(this.settings);
    await this.saveData(this.settings);
  }

  private getActiveNote() {
    const view = this.app.workspace.getActiveViewOfType(MarkdownView);
    const leaf = view?.containerEl.closest<HTMLElement>(".workspace-leaf");
    if (!view?.file || !leaf?.closest(".workspace-split.mod-root") || leaf.ownerDocument !== document) {
      return null;
    }
    return { view, leaf };
  }

  private enter(): void {
    const note = this.getActiveNote();
    if (!note) {
      new Notice("Open a Markdown note in the main window to enter Writing Focus.");
      return;
    }
    if (document.fullscreenElement) {
      new Notice("Exit the current fullscreen view before entering Writing Focus.");
      return;
    }

    const desktopWindow = this.desktopWindow;
    if (!desktopWindow) {
      new Notice("Writing Focus could not access the Obsidian desktop window.");
      return;
    }

    try {
      const requestedFullscreen = !desktopWindow.isFullScreen();
      if (requestedFullscreen) desktopWindow.setFullScreen(true);
      this.session = { leaf: note.leaf, requestedFullscreen, stats: new FocusStats(note.view) };
    } catch (error) {
      new Notice("Writing Focus could not enter fullscreen.");
      console.error("Writing Focus could not enter fullscreen", error);
      return;
    }

    note.leaf.classList.add(LEAF_CLASS);
    document.body.classList.add(FOCUS_CLASS);
    this.session.stats.render(this.settings);
    if (note.view.getMode() === "source") note.view.editor.focus();
  }

  private followActiveNote(): void {
    if (!this.session) return;

    const note = this.getActiveNote();
    if (!note) {
      this.exit();
      return;
    }
    this.session.stats.follow(note.view);
    if (note.leaf === this.session.leaf) return;

    this.session.leaf.classList.remove(LEAF_CLASS);
    this.session.leaf = note.leaf;
    note.leaf.classList.add(LEAF_CLASS);
  }

  private clearFocus(): void {
    this.session?.stats.dispose();
    this.session?.leaf.classList.remove(LEAF_CLASS);
    document.body.classList.remove(FOCUS_CLASS);
    this.session = null;
  }

  private exit(): void {
    const session = this.session;
    if (!session) return;

    this.clearFocus();
    if (!session.requestedFullscreen) return;

    try {
      this.desktopWindow?.setFullScreen(false);
    } catch (error) {
      new Notice("Writing Focus restored the workspace. Use Obsidian’s fullscreen command to leave fullscreen.");
      console.error("Writing Focus could not exit fullscreen", error);
    }
  }
}

class FocusSettingsTab extends PluginSettingTab {
  constructor(private readonly focus: WritingFocusPlugin) {
    super(focus.app, focus);
  }

  display() {
    this.containerEl.empty();
    new Setting(this.containerEl)
      .setName("Session timer")
      .setDesc("Click the timer to pause or resume it.")
      .addToggle(toggle => toggle.setValue(this.focus.settings.timer)
        .onChange(enabled => this.focus.setDisplay("timer", enabled)));
    new Setting(this.containerEl)
      .setName("Word count")
      .setDesc("Show the active note’s word count in focus mode.")
      .addToggle(toggle => toggle.setValue(this.focus.settings.wordCount)
        .onChange(enabled => this.focus.setDisplay("wordCount", enabled)));
    new Setting(this.containerEl)
      .setName("Session word count")
      .setDesc("Show words added during this focus session across all notes you edit.")
      .addToggle(toggle => toggle.setValue(this.focus.settings.sessionWordCount)
        .onChange(enabled => this.focus.setDisplay("sessionWordCount", enabled)));
  }
}
