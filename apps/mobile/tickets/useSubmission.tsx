import { useState } from "react";
import { View, Text } from "react-native";
import { randomUUID } from "expo-crypto";
import type { OfficeClient } from "@office-bot/client";
import { RemoteError, type Action } from "@office-bot/shared";
import { type Live } from "../data";
import { type Drafts, useDraft, type Pending } from "../drafts";
import { explain, t } from "../strings";
import { Button } from "../ui/Controls";
import { confirm } from "../ui/confirm";
import { shared } from "../ui/theme";

type DraftKey = `editor:${string}` | `reply:${string}`;

export type Submit = (action: Action, key?: DraftKey) => void;

const actionLabels: Record<Action["type"], string> = {
  ticket: t.save,
  queue: t.start,
  comment: t.comment,
  answerTicket: t.respond,
  deleteTicket: t.remove,
  takeQuestion: t.take,
  retryRevision: t.revision,
  retryReport: t.report,
  workflow: t.flows,
  statuses: t.status,
  run: t.run,
  resume: t.resume,
  pause: t.pause,
  delete: t.remove,
  cancel: t.cancel,
  pauseTicket: t.pause,
  resumeTicket: t.resume,
};

function scope(action: Action) {
  if (action.type === "queue") {
    return action.tickets.map((x) => "TASK-" + x.id).join(", ");
  }
  if (action.type === "ticket") {
    return action.draft.title;
  }
  if (action.type === "workflow") {
    return action.draft.name;
  }
  if (action.type === "statuses") {
    return t.status;
  }
  if (action.type === "cancel") {
    return "#" + action.runId;
  }

  return (
    (["run", "resume", "pause", "delete"].includes(action.type)
      ? t.flows + " #"
      : "TASK-") + action.current.id
  );
}

export function useSubmission(
  client: OfficeClient,
  live: Live,
  drafts: Drafts,
  ready: boolean,
  deviceId: string | undefined,
  onSaved: (action: Action) => void,
) {
  const [pending, setPending] = useDraft(drafts, "pending");
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState("");
  const changedDevice = pending && pending.deviceId !== deviceId;
  const busy = sending || !ready || !!pending;

  async function send(item: Pending, retry = false) {
    if (!ready || item.deviceId !== deviceId) {
      return;
    }
    if (
      retry ? drafts.get("pending")?.id !== item.id : !!drafts.get("pending")
    ) {
      return;
    }
    if (!drafts.start()) {
      return;
    }
    setSending(true);
    setFailure("");
    setPending(item);
    try {
      await drafts.flush();
      if (retry) {
        await client.retryChange(item.id, item.action);
      } else {
        await client.change(item.id, item.action);
      }
      drafts.finish(item);
      if (!retry) {
        onSaved(item.action);
      } else {
        setFailure(t.received);
      }
    } catch (error) {
      if (!(error instanceof RemoteError && error.reason === "offline")) {
        setPending();
        setFailure(explain(error));
      }
    } finally {
      drafts.end();
      setSending(false);
      live.refresh();
    }
  }

  async function check(item: Pending) {
    setSending(true);
    try {
      if (await client.received(item.id, "ticket")) {
        drafts.finish(item);
        setFailure(t.received);
      } else {
        setFailure(t.notReceived);
      }
    } catch (error) {
      setFailure(explain(error));
    } finally {
      setSending(false);
      live.refresh();
    }
  }

  const submit: Submit = (action, key) => {
    if (!busy) {
      void send({
        action,
        deviceId,
        id: randomUUID(),
        key,
        original: key ? drafts.get(key) : undefined,
      });
    }
  };
  const description =
    pending &&
    [scope(pending.action), actionLabels[pending.action.type]].join(" · ");
  const notice = (
    <>
      {!!failure && (
        <Text
          style={failure === t.received ? shared.caption : shared.error}
          onPress={() => setFailure("")}
        >
          {failure}
        </Text>
      )}
      {pending && !sending && (
        <View style={shared.panel}>
          <Text style={shared.text}>{description}</Text>
          <Text style={shared.caption}>
            {changedDevice ? t.previousDevice : t.unknown}
          </Text>
          <View style={shared.wrap}>
            <Button
              title={t.check}
              disabled={!ready || changedDevice}
              onPress={() => void check(pending)}
            />
            <Button
              title={t.retry}
              disabled={!ready || changedDevice}
              onPress={() =>
                confirm(
                  t.retry,
                  description + "\n" + t.unknown,
                  () => void send(pending, true),
                )
              }
            />
            <Button
              compact
              icon="x"
              title={t.discard}
              onPress={() =>
                confirm(t.discard, t.unknown, () => {
                  setPending();
                  setFailure("");
                })
              }
            />
          </View>
        </View>
      )}
    </>
  );

  return { busy, notice, submit };
}
