import { dirname, join } from "node:path";
import { answerKey } from "#shared/workspace/drafts";
import { readFile, unlink, writeFile } from "node:fs/promises";
import { expect, it } from "vitest";
import { stageTicketFiles } from "../../db/ticket-files";
import { readDrafts, saveDraft } from "../../db/drafts";
import { setup, task } from "../work-fixture";

it("keeps staged bytes for retry after a stale file selection and deletes them with their owner", async () => {
  const { store, work, path } = setup();
  const draft = { ...task, status: "backlog" };
  const key = "ticket:new";
  const source = join(dirname(path), "brief.txt");
  await writeFile(source, "First copy");
  const [file] = await stageTicketFiles(store.db, key, draft, [source]);
  expect(readDrafts(store.db)[key]?.uploads).toEqual([file]);
  const id = file!.id;
  expect(() =>
    work.change({ type: "ticket", draft, uploads: { key, ids: [id, id] } }),
  ).toThrow();
  expect(work.tickets.count()).toBe(0);
  work.change({ type: "ticket", draft, uploads: { key, ids: [id] } });
  saveDraft(store.db, key, null);
  const ticket = work.tickets.get(1);
  expect(ticket.files).toEqual([file]);
  const read = () =>
    store.db
      .prepare(
        "SELECT hex(content) AS bytes FROM ticket_files WHERE id=? AND ticket=?",
      )
      .get(id, ticket.id);
  expect(read()?.bytes).toBe(
    Buffer.from("First copy").toString("hex").toUpperCase(),
  );
  expect(() =>
    work.change({
      type: "ticket",
      current: ticket,
      draft,
      removedFiles: [id, -1],
    }),
  ).toThrow();
  expect(work.tickets.get(1)).toEqual(ticket);
  expect(read()).toBeDefined();
  work.change({ type: "deleteTicket", current: ticket, position: 0 });
  expect(read()).toBeUndefined();
});

it("delivers only selected bytes once in the requesting thread after a file-only answer", async () => {
  const { store, work, dispatch, provider, idle, path } = setup();
  provider
    .mockResolvedValueOnce({
      reply: "Please attach the totals",
      outcome: "blocked",
      question: {
        requestType: "materials",
        text: "Send totals.csv",
        suggestions: [],
      },
    })
    .mockResolvedValueOnce({ reply: "Read the totals", outcome: "done" });
  dispatch.change({ type: "ticket", draft: task });
  await idle();
  const current = work.tickets.get(1);
  const key = answerKey(current, current.questions!.at(-1)!.id);
  const reply = { choice: null, comment: "" };
  const source = join(dirname(path), "totals.csv");
  const csv = "day,total\nMon,42\n";
  await writeFile(source, csv);
  const [file, removed] = await stageTicketFiles(store.db, key, reply, [
    source,
    source,
  ]);
  await writeFile(source, "Modified after selection");
  saveDraft(store.db, key, { ...reply, uploads: [file!] });
  const command = {
    type: "answerTicket" as const,
    current,
    reply,
    uploadIds: [file!.id],
  };
  for (const uploadIds of [[], [removed!.id], [file!.id, file!.id]]) {
    expect(() => work.change({ ...command, uploadIds })).toThrow();
    expect(work.tickets.get(1)).toEqual(current);
    expect(readDrafts(store.db)[key]?.uploads).toEqual([file]);
  }
  dispatch.change(command);
  expect(() => dispatch.change(command)).toThrow();
  await idle();
  dispatch.tick();
  expect(provider).toHaveBeenCalledTimes(2);
  const resumed = provider.mock.calls[1]![0];
  const { attachedFiles } = JSON.parse(resumed.prompt.split("\n").at(-1)!) as {
    attachedFiles: { name: string; path: string }[];
  };
  expect(attachedFiles).toMatchObject([{ name: "totals.csv" }]);
  const delivered = attachedFiles[0]!.path;
  expect(resumed.workspace.readableFiles).toContain(delivered);
  expect(await readFile(delivered, "utf8")).toBe(csv);
  expect(readDrafts(store.db)[key]).toBeUndefined();
  expect(work.tickets.get(1)).toMatchObject({
    status: "done",
    chat: current.chat,
    questions: [{ reply: { ...reply, files: [file] } }],
  });
  const transcript = store.conversations.transcript(current.chat!);
  expect(transcript.draftFiles).toEqual([]);
  expect(transcript.turns).toMatchObject([
    { files: [] },
    { text: "", files: [{ name: "totals.csv" }] },
  ]);
});

it("does not accept files from another question or use an attachment to authorize a decision", async () => {
  const { store, work, dispatch, provider, idle, path } = setup();
  const reply = { choice: null, comment: "" };
  const source = join(dirname(path), "sample.csv");
  await writeFile(source, "x,y");
  for (const requestType of ["materials", "decision"] as const) {
    provider.mockResolvedValueOnce({
      reply: "Waiting",
      outcome: "blocked",
      question: { text: "Input?", requestType, suggestions: [] },
    });
    dispatch.change({ type: "ticket", draft: task });
    await idle();
    const current = work.tickets.get(work.tickets.count());
    const question = current.questions!.at(-1)!;
    const key = answerKey(
      current,
      requestType === "materials" ? question.id + 1 : question.id,
    );
    const [file] = await stageTicketFiles(store.db, key, reply, [source]);
    expect(() =>
      work.change({
        type: "answerTicket",
        current,
        reply: { ...reply, comment: "Ready" },
        uploadIds: [file!.id],
      }),
    ).toThrow();
    expect(work.tickets.get(current.id)).toEqual(current);
    expect(readDrafts(store.db)[key]?.uploads).toEqual([file]);
  }
});

it("retries a failed material import without sending an empty turn to the provider", async () => {
  const { store, work, dispatch, provider, idle, path } = setup();
  provider
    .mockResolvedValueOnce({
      reply: "Waiting for a file",
      outcome: "blocked",
      question: {
        requestType: "materials",
        text: "Send sample.csv",
        suggestions: [],
      },
    })
    .mockResolvedValueOnce({ reply: "Received", outcome: "done" });
  dispatch.change({ type: "ticket", draft: task });
  await idle();
  const current = work.tickets.get(1);
  const key = answerKey(current, current.questions!.at(-1)!.id);
  const source = join(dirname(path), "sample.csv");
  const unavailable = join(dirname(path), "attachments");
  await writeFile(source, "value\n42");
  await writeFile(unavailable, "Block directory creation");
  const reply = { choice: null, comment: "" };
  const [file] = await stageTicketFiles(store.db, key, reply, [source]);
  dispatch.change({
    type: "answerTicket",
    current,
    reply,
    uploadIds: [file!.id],
  });
  await idle();
  const failed = work.tickets.get(1);
  expect(failed.status).toBe("blocked");
  expect(provider).toHaveBeenCalledTimes(1);
  await unlink(unavailable);
  dispatch.change({ type: "resumeTicket", current: failed });
  await idle();
  expect(provider).toHaveBeenCalledTimes(2);
  expect(store.conversations.sentFiles(current.chat!.thread)).toMatchObject([
    { name: "sample.csv" },
  ]);
  expect(work.tickets.get(1)).toMatchObject({
    status: "done",
    chat: current.chat,
  });
});
