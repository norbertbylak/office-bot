import type { ChatDraft } from "#shared/workspace/drafts";

export function emptyChat(): ChatDraft {
  return { text: "", tickets: [], references: [] };
}

export function draftMessage({ text, references }: ChatDraft) {
  return [text.trim(), ...references.map((path) => JSON.stringify(path))]
    .filter(Boolean)
    .join("\n\n");
}

export function appendNotes(text: string, notes: string[]) {
  const existing = "\n" + text + "\n";
  const additions = [...new Set(notes)].filter(
    (note) => !existing.includes("\n" + note + "\n"),
  );
  if (!additions.length) return text;
  return (text ? text + "\n\n" : "") + additions.join("\n");
}
