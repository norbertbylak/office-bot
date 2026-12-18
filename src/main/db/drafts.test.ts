import { expect, it } from "vitest";
import { address, setup } from "../work/work-fixture";
import { WorkspaceStore } from "./workspace-store";
import { readDrafts, saveDraft } from "./drafts";

it("restores unsent chat and answer drafts after reopening the database without submitting either", () => {
  const { store, path } = setup();
  const thread = store.newChat(address);
  const draft = {
    text: "Needs review",
    tickets: [3],
    references: ["Shared/brief.md"],
  };
  store.addDraftFiles({ ...address, thread }, [
    { id: "upload", name: "quote.txt" },
  ]);
  expect(store.conversations.history()[0]?.draftFile).toBe("quote.txt");
  saveDraft(store.db, `chat:${thread}`, draft);
  saveDraft(store.db, "answer:3:2:1", { choice: "PLN", comment: "Gross" });
  store.db.close();
  const reopened = new WorkspaceStore(path);
  try {
    const saved = readDrafts(reopened.db);
    expect(saved[`chat:${thread}`]).toEqual(draft);
    expect(saved["answer:3:2:1"]).toEqual({ choice: "PLN", comment: "Gross" });
    expect(saved["answer:3:3:2"]).toBeUndefined();
    expect(reopened.chat(address, thread).turns).toEqual([]);
    saveDraft(reopened.db, "answer:3:2:1", null);
    expect(readDrafts(reopened.db)).toEqual({ [`chat:${thread}`]: draft });
    expect(() => saveDraft(reopened.db, "chat:missing", draft)).toThrow();
  } finally {
    reopened.db.close();
  }
});
