import { getFrontMatterInfo, setIcon, type Editor, type MarkdownView, type TFile } from "obsidian";

export interface StatsSettings {
  timer: boolean;
  wordCount: boolean;
  sessionWordCount: boolean;
}

const segmenter = new Intl.Segmenter(undefined, { granularity: "word" });

function wordCounts(text: string) {
  const body = text.slice(getFrontMatterInfo(text).contentStart);
  const frequencies = new Map<string, number>();
  let total = 0;
  for (const segment of segmenter.segment(body)) {
    if (!segment.isWordLike) continue;
    const word = segment.segment.toLowerCase();
    frequencies.set(word, (frequencies.get(word) ?? 0) + 1);
    total++;
  }
  return { frequencies, total };
}

interface NoteProgress {
  initial: Map<string, number>;
  added: number;
}

function formatWords(count: number) {
  return `${count.toLocaleString()} ${count === 1 ? "word" : "words"}`;
}

function elapsedTime(milliseconds: number): string {
  const seconds = Math.floor(milliseconds / 1000);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  const parts = hours ? [hours, minutes, seconds % 60] : [minutes, seconds % 60];
  return parts.map(part => String(part).padStart(2, "0")).join(":");
}

export class FocusStats {
  private startedAt = performance.now();
  private pausedAt?: number;
  private readonly footer = createDiv("writing-focus-stats");
  private readonly timer = this.footer.createEl("button", { cls: "clickable-icon" });
  private readonly timerIcon = this.timer.createSpan();
  private readonly timeValue = this.timer.createSpan();
  private readonly words = this.footer.createSpan();
  private readonly sessionWords = this.footer.createSpan();
  private readonly notes = new Map<TFile, NoteProgress>();
  private interval?: number;
  private pendingCount?: number;
  private pendingEdit?: { file: TFile; text: string };

  constructor(private view: MarkdownView) {
    this.timeValue.setAttribute("role", "timer");
    this.timer.onmousedown = event => event.preventDefault();
    this.timer.onclick = () => {
      this.togglePause();
      if (this.view.getMode() === "source") this.view.editor.focus();
    };
  }

  render(settings: StatsSettings) {
    this.timer.hidden = !settings.timer;
    this.words.hidden = !settings.wordCount;
    this.sessionWords.hidden = !settings.sessionWordCount;
    this.updateTimer();
    this.follow(this.view);
  }

  togglePause() {
    const now = performance.now();
    if (this.pausedAt === undefined) {
      this.pausedAt = now;
    } else {
      this.startedAt += now - this.pausedAt;
      this.pausedAt = undefined;
    }
    this.updateTimer();
  }

  private updateTimer() {
    window.clearInterval(this.interval);
    if (this.timer.hidden) return;
    const paused = this.pausedAt !== undefined;
    this.timer.setAttribute("aria-label", paused ? "Resume session timer" : "Pause session timer");
    setIcon(this.timerIcon, paused ? "play" : "pause");
    const tick = () => this.timeValue.setText(elapsedTime((this.pausedAt ?? performance.now()) - this.startedAt));
    tick();
    if (!paused) this.interval = window.setInterval(tick, 1000);
  }

  follow(view: MarkdownView) {
    this.flushEdit();
    this.view = view;
    if (this.timer.hidden && this.words.hidden && this.sessionWords.hidden) {
      this.footer.remove();
    } else if (this.footer.parentElement !== view.containerEl) {
      view.containerEl.appendChild(this.footer);
    }
    if (view.file) this.refreshCount(view.file, view.getViewData());
  }

  onEdit(editor: Editor) {
    const file = this.view.file;
    if (!file || editor !== this.view.editor) return;
    // Obsidian can reuse the same editor for a different file before the next tick.
    if (this.pendingEdit && this.pendingEdit.file !== file) this.flushEdit();
    this.pendingEdit = { file, text: editor.getValue() };
    // When both counters are hidden we only need a final count on switch or reveal.
    if (this.words.hidden && this.sessionWords.hidden) return;
    if (this.pendingCount === undefined) {
      this.pendingCount = window.setTimeout(() => this.flushEdit(), 250);
    }
  }

  private flushEdit() {
    if (!this.pendingEdit) return;
    window.clearTimeout(this.pendingCount);
    this.pendingCount = undefined;
    this.refreshCount(this.pendingEdit.file, this.pendingEdit.text);
    this.pendingEdit = undefined;
  }

  private refreshCount(file: TFile, text: string) {
    const { frequencies, total } = wordCounts(text);
    const progress = this.notes.get(file);
    if (!progress) {
      this.notes.set(file, { initial: frequencies, added: 0 });
    } else {
      // Only additional occurrences count. Cutting old prose cannot erase new work.
      progress.added = 0;
      for (const [word, count] of frequencies) {
        progress.added += Math.max(0, count - (progress.initial.get(word) ?? 0));
      }
    }
    if (!this.words.hidden) this.words.setText(formatWords(total));
    if (!this.sessionWords.hidden) {
      let added = 0;
      for (const note of this.notes.values()) added += note.added;
      this.sessionWords.setText(`${formatWords(added)} this session`);
    }
  }

  dispose() {
    window.clearInterval(this.interval);
    window.clearTimeout(this.pendingCount);
    this.notes.clear();
    this.footer.remove();
  }
}
