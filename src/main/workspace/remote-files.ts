import {
  attachment,
  id,
  maxUploadBytes,
  RemoteError,
  z,
} from "@office-bot/shared";
import { chatTopic } from "#shared/workspace/bridge";
import type { Drafts, FileDraftKey } from "#shared/workspace/drafts";
import { fileKey } from "../db/drafts";
import { stageUploads } from "../db/ticket-files";
import { importFiles } from "./chat-files";
import { filePreview, importSharedFiles } from "./shared-files";
import type { WorkspaceRuntime } from "./host";

const upload = z.object({
  key: z.enum(["chooseFiles", "chooseTicketFiles", "addSharedFiles"]),
  args: z.array(z.unknown()).max(2),
  files: z.array(attachment).min(1).max(64),
});

export async function receiveFiles(
  { store, dataDir, changed }: WorkspaceRuntime,
  device: string,
  input: unknown,
  authorize: () => void,
) {
  const { key, args, files } = upload.parse(input);
  const selection = files.map(({ name, data }) => ({
    name,
    content: Buffer.from(data, "base64"),
  }));
  if (
    selection.reduce((total, file) => total + file.content.length, 0) >
    maxUploadBytes
  )
    throw new RemoteError("limit");
  if (key === "addSharedFiles") {
    try {
      return await importSharedFiles(dataDir, selection);
    } finally {
      changed("files");
    }
  }
  if (key === "chooseTicketFiles") {
    const draftKey = z.string().parse(args[0]) as FileDraftKey;
    const draft = z
      .record(z.string(), z.unknown())
      .parse(args[1]) as unknown as Drafts[FileDraftKey];
    return stageUploads(store.db, draftKey, draft, selection, device);
  }
  const address = z
    .strictObject({ agentId: id, thread: id, project: z.string() })
    .parse(args[0]);
  store.checkAddress(address);
  store.conversations.checkThread(address);
  await importFiles(
    dataDir,
    selection.map(({ name, content }) => ({ name, read: () => content })),
    (items) => {
      authorize();
      store.addDraftFiles(address, items, device);
    },
  );
  changed(chatTopic(address.agentId), "history");
  return true;
}
export function previewUpload(
  { store }: WorkspaceRuntime,
  device: string,
  args: unknown[],
) {
  const owner = z.union([z.int().positive(), z.string()]).parse(args[0]);
  const column = typeof owner === "number" ? "ticket" : "draft";
  const row = store.db
    .prepare(
      "SELECT name,content FROM ticket_files WHERE " + column + "=? AND id=?",
    )
    .get(
      typeof owner === "number"
        ? owner
        : fileKey(owner as FileDraftKey, device),
      z.int().positive().parse(args[1]),
    );
  if (!row || !(row.content instanceof Uint8Array))
    throw new RemoteError("invalid");
  if (row.content.byteLength > maxUploadBytes) return { kind: "large" };
  return filePreview(String(row.name), Buffer.from(row.content));
}
