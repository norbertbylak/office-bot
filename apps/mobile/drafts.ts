import { useSyncExternalStore } from "react";
import * as SecureStore from "expo-secure-store";
import type {
  Action,
  Board,
  Conversation,
  Ticket,
  message,
  z,
  attachment,
} from "@office-bot/shared";

export type ChatDraft = Omit<z.infer<typeof message>, "agentId" | "thread"> & {
  uncertain?: boolean;
};
export interface ChatAddress {
  agentId: string;
  thread: string;
  location: Conversation["location"] | { kind: "draft"; id: string };
}
export type Upload = z.infer<typeof attachment>;
export interface ReplyDraft {
  comment: string;
  choice: string | null;
  uploads?: Upload[];
  mentions?: import("../../src/shared/office/mentions").Mention[];
}
export interface EditorDraft {
  draft: Extract<Action, { type: "ticket" }>["draft"];
  uploads?: Upload[];
  dependencies?: string;
  removedFiles?: number[];
  newGoal?: string;
}
export interface Pending {
  id: string;
  deviceId?: string;
  action: Action;
  key?: string;
  original?: ReplyDraft | EditorDraft;
}

interface Values {
  [key: `chat:${string}`]: ChatDraft;
  [key: `reply:${string}`]: ReplyDraft;
  [key: `editor:${string}`]: EditorDraft;
  pending: Pending;
}

export type TicketDraftKey = Exclude<
  keyof Values,
  "pending" | `chat:${string}`
>;

export function draftQuestion(key: TicketDraftKey) {
  const start = key.indexOf("{");
  if (!key.startsWith("reply:") || start < 0) return;
  try {
    const question = JSON.parse(key.slice(start)) as Ticket["question"];
    return typeof question?.text === "string" ? question.text : undefined;
  } catch {
    return undefined;
  }
}

export function replyKey(ticket: Ticket) {
  const question = ticket.question;
  if (!question) return `reply:${ticket.id}:comment` as const;
  return `reply:${ticket.id}:${ticket.version}:${JSON.stringify(question)}` as const;
}

// A saved office owns drafts even while another notification or editor is open.
// Acknowledgements may arrive after a new form has already replaced the old one.
export class Drafts {
  private tickets = new Map<number, Ticket>();
  private pages = new Map<number, Board>();
  readonly chats = new Map<string, ChatAddress>();

  private chatDrafts = new Map<string, ChatDraft>();
  readChats = (): ReadonlyMap<string, ChatDraft> => this.chatDrafts;

  localChat(
    agentId: string,
    thread: string | undefined,
    offline: boolean,
  ): ChatAddress | undefined {
    // A restored draft can open before the socket detects a disconnect.
    // Only the live thread query can confirm its current destination.
    if (thread) {
      const draft = this.chatDrafts.get(thread);
      if (draft) {
        return {
          agentId,
          thread,
          location: { kind: "draft", id: draft.locationId },
        };
      }
    }
    return offline ? this.chats.get(thread ?? agentId) : undefined;
  }

  private indexChat(key: keyof Values) {
    if (!key.startsWith("chat:")) return;
    const draft = this.values[key as `chat:${string}`];
    const thread = key.slice("chat:".length);
    this.chatDrafts = new Map(this.chatDrafts);
    if (draft && (draft.text || draft.files?.length || draft.ticketIds?.length))
      this.chatDrafts.set(thread, draft);
    else this.chatDrafts.delete(thread);
  }

  ticketDraftKeys() {
    return Object.keys(this.values).filter(
      (key): key is TicketDraftKey =>
        key.startsWith("reply:") || key.startsWith("editor:"),
    );
  }

  cacheBoard(offset: number, selected: number | undefined, page: Board) {
    if (selected === undefined) this.pages.set(offset, page);
    else this.tickets.delete(selected);
    for (const ticket of page.tickets) this.tickets.set(ticket.id, ticket);
  }
  cachedBoard(offset: number, selected?: number) {
    const page = this.pages.get(offset);
    if (selected === undefined) return page;
    const ticket = this.tickets.get(selected);
    return ticket
      ? {
          ...page,
          more: page?.more ?? false,
          statuses: page?.statuses ?? [],
          tickets: [ticket],
        }
      : undefined;
  }
  private listeners = new Set<() => void>();
  private writes = Promise.resolve();
  private values: Partial<Values> = {};
  private forgotten = false;
  failed = false;
  private sending = false;
  start() {
    if (this.sending) return false;
    this.sending = true;
    return true;
  }
  end() {
    this.sending = false;
  }

  constructor(private readonly storageKey: string) {}
  async restore() {
    const raw = await SecureStore.getItemAsync(this.storageKey);
    if (raw) {
      this.values = JSON.parse(raw) as Partial<Values>;
      for (const key of Object.keys(this.values))
        this.indexChat(key as keyof Values);
    }
    return this;
  }
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  get<K extends keyof Values>(key: K) {
    return this.values[key];
  }
  set<K extends keyof Values>(key: K, value: Values[K] | undefined) {
    if (this.forgotten) return;
    if (value === undefined) delete this.values[key];
    else this.values[key] = value;
    this.indexChat(key);
    for (const listener of this.listeners) listener();
    this.writes = this.writes
      .then(async () => {
        if (this.forgotten || this.values[key] !== value) return;
        await SecureStore.setItemAsync(
          this.storageKey,
          JSON.stringify(this.values),
          { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY },
        );
        this.failed = false;
      })
      .catch(() => {
        this.failed = true;
      })
      .finally(() => {
        for (const listener of this.listeners) listener();
      });
  }
  finish(pending: Pending) {
    if (this.values.pending?.id !== pending.id) return;
    const key = pending.key as keyof Values | undefined;
    if (
      key &&
      JSON.stringify(this.get(key)) === JSON.stringify(pending.original)
    )
      this.set(key, undefined);
    this.set("pending", undefined);
  }
  flush() {
    return this.writes;
  }
  async forget() {
    this.forgotten = true;
    await this.writes;
    await SecureStore.deleteItemAsync(this.storageKey);
  }
}
export function useDraft<K extends keyof Values>(drafts: Drafts, key: K) {
  const value = useSyncExternalStore(drafts.subscribe, () => drafts.get(key));
  return [value, (next?: Values[K]) => drafts.set(key, next)] as const;
}
