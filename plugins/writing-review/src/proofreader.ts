import { LocalLinter, SuggestionKind } from "harper.js";
import { binaryInlined } from "harper.js/binaryInlined";
import type { Edit } from "./review";

self.onmessage = async ({ data }: MessageEvent<{ text: string; words: string[] }>) => {
  const { text, words } = data;
  try {
    const linter = new LocalLinter({ binary: binaryInlined });
    if (words.length) await linter.importWords(words);
    const lints = await linter.lint(text, { language: "markdown" });
    const edits: Edit[] = [];
    for (const lint of lints) {
      const { start, end } = lint.span();
      const original = lint.get_problem_text();
      if (text.slice(start, end) !== original) continue;

      const choices = lint.suggestions().map((suggestion) => {
        const replacement = suggestion.get_replacement_text();
        return suggestion.kind() === SuggestionKind.InsertAfter ? original + replacement : replacement;
      });
      const kind = lint.lint_kind() === "Miscellaneous" ? "Usage" : lint.lint_kind_pretty();
      const reason = lint.message().replace(/`([^`]+)`/g, "“$1”");
      edits.push({ start, end, kind, reason, choices });
    }
    self.postMessage({ edits });
  } catch {
    self.postMessage({ error: "The offline proofreader failed. Try a smaller selection." });
  }
};
