import { MarkdownView, Notice, Plugin } from "obsidian";

const FOCUS_CLASS = "writing-focus-active";
const LEAF_CLASS = "writing-focus-leaf";

interface FocusSession {
  leaf: HTMLElement;
  requestedFullscreen: boolean;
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

  onload(): void {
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
      this.session = { leaf: note.leaf, requestedFullscreen };
    } catch (error) {
      new Notice("Writing Focus could not enter fullscreen.");
      console.error("Writing Focus could not enter fullscreen", error);
      return;
    }

    note.leaf.classList.add(LEAF_CLASS);
    document.body.classList.add(FOCUS_CLASS);
    if (note.view.getMode() === "source") note.view.editor.focus();
  }

  private followActiveNote(): void {
    if (!this.session) return;

    const note = this.getActiveNote();
    if (!note) {
      this.exit();
      return;
    }
    if (note.leaf === this.session.leaf) return;

    this.session.leaf.classList.remove(LEAF_CLASS);
    this.session.leaf = note.leaf;
    note.leaf.classList.add(LEAF_CLASS);
  }

  private clearFocus(): void {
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
