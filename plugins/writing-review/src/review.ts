export interface Edit {
  start: number;
  end: number;
  kind: string;
  reason: string;
  choices: string[];
}

// Mask the entire document before slicing a selection, including partial code blocks.
// Keep UTF-16 offsets aligned with Obsidian and Harper, even for emoji.
export function prose(text: string): string {
  const hide = (part: string) => part.replace(/[^\r\n]/g, " ");
  let fence = "";
  let frontmatter = /^---[ \t]*\r?\n/.test(text);
  const lines = text.split("\n").map((line, index) => {
    if (frontmatter) {
      if (index && /^(---|\.\.\.)\s*$/.test(line)) frontmatter = false;
      return hide(line);
    }
    if (fence) {
      const closing = line.trim();
      if (closing.startsWith(fence) && /^(`+|~+)$/.test(closing)) fence = "";
      return hide(line);
    }
    const opening = line.match(/^\s*(`{3,}|~{3,})/);
    if (opening) {
      fence = opening[1];
      return hide(line);
    }
    return line;
  });
  return lines.join("\n")
    .replace(/%%[\s\S]*?(?:%%|$)|<!--[\s\S]*?(?:-->|$)/g, hide)
    .replace(/(`+)[^\n]*?\1|!?\[\[[^\n]*?\]\]|!?\[[^\]\n]*\]\([^\n]*?\)|https?:\/\/[^\s]+|<[^>\n]+>/g, hide);
}

export function editorialPass(text: string): Edit[] {
  const edits: Edit[] = [];
  const phrases = new Map([
    ["in order to", "to"],
    ["due to the fact that", "because"],
    ["at this point in time", "now"],
    ["in the event that", "if"],
    ["for the purpose of", "for"],
    ["a large number of", "many"],
  ]);
  const wordy = new RegExp("\\b(" + [...phrases.keys()].join("|") + ")\\b", "gi");
  for (const match of text.matchAll(wordy)) {
    const original = match[0];
    let replacement = phrases.get(original.toLowerCase())!;
    if (/^[A-Z]/.test(original)) replacement = replacement[0].toUpperCase() + replacement.slice(1);
    edits.push({
      start: match.index!, end: match.index! + original.length, kind: "Concision",
      reason: "Would the shorter phrase keep the same meaning and rhythm?", choices: [replacement],
    });
  }

  const sentences = new Intl.Segmenter("en", { granularity: "sentence" });
  let lastOpening = "";
  for (const { segment, index } of sentences.segment(text)) {
    const sentence = segment.trim();
    const words = sentence.match(/[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*/gu) ?? [];
    const opening = words.slice(0, 2).join(" ").toLowerCase();
    const repeated = words.length > 3 && lastOpening === opening;
    lastOpening = opening;
    if (words.length < 35 && !repeated) continue;
    const start = index + segment.indexOf(sentence);
    edits.push({
      start, end: start + sentence.length,
      kind: repeated ? "Repeated opening" : "Sentence length",
      reason: repeated
        ? "Two sentences start with the same words. Is the repetition intentional?"
        : `This sentence has ${words.length} words. Would a pause or a split help the reader?`,
      choices: [],
    });
  }
  return edits;
}

export function reviewable(edits: Edit[], raw: string, masked: string): Edit[] {
  return edits.filter(({ start, end }) =>
    start >= 0 && end > start && end <= raw.length &&
    raw.slice(start, end) === masked.slice(start, end) && raw.slice(start, end).trim()
  ).sort((a, b) => a.start - b.start || a.end - b.end);
}

export function overlaps(a: Edit, b: Edit): boolean {
  return a.start < b.end && b.start < a.end;
}
