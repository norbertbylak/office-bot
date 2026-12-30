import { useCallback, useRef, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { randomUUID } from "expo-crypto";
import type { OfficeClient } from "@office-bot/client";
import type { Action, Board, Summary, Ticket } from "@office-bot/shared";
import { canAnswer } from "../../src/shared/work/decision";
import { revisionOf } from "../../src/shared/work/revision";
import { ticketLimits } from "../../src/shared/work/tickets";
import { useLive, type Live } from "./data";
import { Button, Field, Header, c, s } from "./ui";
import { explain, t } from "./strings";

interface Props {
  client: OfficeClient;
  live: Live;
  summary: Summary;
  initialTicket?: number;
}
type Save = (action: Action) => void;
interface EditorProps {
  ticket?: Ticket;
  summary: Summary;
  board: Board;
  back: () => void;
  save: Save;
  busy: boolean;
}

function Editor({ ticket, summary, board, back, save, busy }: EditorProps) {
  const [title, setTitle] = useState(ticket?.title ?? "");
  const [description, setDescription] = useState(ticket?.description ?? "");
  const [agentId, setAgent] = useState(ticket?.agentId ?? null);
  const [status, setStatus] = useState(ticket?.status ?? "backlog");
  const agents = [
    { id: null, name: t.unassigned },
    { id: "me", name: t.me },
    ...summary.agents,
  ];
  return (
    <View style={s.flex}>
      <Header back={back} title={ticket ? t.edit : t.newTicket} />
      <ScrollView
        contentContainerStyle={s.body}
        keyboardShouldPersistTaps="handled"
      >
        <Field
          value={title}
          onChangeText={setTitle}
          placeholder={t.title}
          maxLength={ticketLimits.title}
        />
        <Field
          style={{ minHeight: 130, textAlignVertical: "top" }}
          multiline
          value={description}
          onChangeText={setDescription}
          placeholder={t.description}
          maxLength={ticketLimits.description}
        />
        <Text style={s.label}>{t.assignee}</Text>
        <View style={s.wrap}>
          {agents.map((item) => (
            <Button
              key={item.id ?? "none"}
              title={item.name}
              primary={agentId === item.id}
              onPress={() => setAgent(item.id)}
            />
          ))}
        </View>
        <Text style={s.label}>{t.status}</Text>
        <View style={s.wrap}>
          {board.statuses.map((item) => (
            <Button
              key={item.id}
              title={item.label}
              primary={item.id === status}
              onPress={() => setStatus(item.id)}
            />
          ))}
        </View>
        <Button
          title={t.save}
          icon="check"
          primary
          disabled={busy || !title.trim()}
          onPress={() =>
            save({
              type: "ticket",
              ...(ticket && { current: revisionOf(ticket) }),
              draft: { agentId, status, title, description },
            })
          }
        />
      </ScrollView>
    </View>
  );
}

interface DetailsProps {
  ticket: Ticket;
  summary: Summary;
  back: () => void;
  edit: () => void;
  save: Save;
  busy: boolean;
}

function Details({ ticket, summary, back, edit, save, busy }: DetailsProps) {
  const [comment, setComment] = useState("");
  const [choice, choose] = useState<string | null>(null);
  const current = revisionOf(ticket);
  const question = ticket.question;
  const reply = { choice, comment };
  return (
    <View style={s.flex}>
      <Header title={"TASK-" + ticket.id} back={back}>
        {ticket.editable && (
          <Button title={t.edit} icon="edit-2" onPress={edit} />
        )}
      </Header>
      <ScrollView
        contentContainerStyle={s.body}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={s.h2}>{ticket.title}</Text>
        <Text style={s.sub}>
          {ticket.status} ·{" "}
          {summary.agents.find((a) => a.id === ticket.agentId)?.name ??
            (ticket.agentId === "me" ? t.me : t.unassigned)}
        </Text>
        {!!ticket.description && (
          <Text selectable style={s.text}>
            {ticket.description}
          </Text>
        )}
        {ticket.status === "backlog" && (
          <Button
            primary
            icon="play"
            disabled={busy}
            title={t.start}
            onPress={() => save({ type: "queue", tickets: [current] })}
          />
        )}
        {["todo", "running", "waiting"].includes(ticket.status) && (
          <Button
            icon="pause"
            disabled={busy}
            title={t.pause}
            onPress={() => save({ type: "pauseTicket", current })}
          />
        )}
        {ticket.status === "blocked" && (
          <Button
            icon="play"
            disabled={busy}
            title={t.resume}
            onPress={() => save({ type: "resumeTicket", current })}
          />
        )}
        {question && (
          <View style={s.panel}>
            <Text style={[s.label, { color: c.peach }]}>{t.needs}</Text>
            <Text selectable style={s.text}>
              {question.text}
            </Text>
            <View style={s.wrap}>
              {question.suggestions.map((item) => (
                <Button
                  key={item}
                  title={
                    (question.isOutput ||
                      question.requestType === "decision") &&
                    ["approve", "reject", "changes"].includes(item)
                      ? t[item as "approve" | "reject" | "changes"]
                      : item
                  }
                  primary={choice === item}
                  onPress={() => choose(choice === item ? null : item)}
                />
              ))}
            </View>
          </View>
        )}
        <Field
          value={comment}
          onChangeText={setComment}
          placeholder={question ? t.answer : t.comment}
          multiline
          maxLength={ticketLimits.comment}
        />
        <Button
          primary
          title={question ? t.respond : t.comment}
          disabled={
            busy || (question ? !canAnswer(question, reply) : !comment.trim())
          }
          onPress={() =>
            save(
              question
                ? { type: "answerTicket", current, reply }
                : {
                    type: "comment",
                    current,
                    text: comment,
                    position: ticket.position,
                  },
            )
          }
        />
        {!!ticket.activity.length && <Text style={s.label}>{t.activity}</Text>}
        {ticket.activity
          .slice()
          .reverse()
          .map((entry, i) => (
            <View key={String(entry.at) + "-" + i} style={s.card}>
              <Text selectable style={s.text}>
                {entry.text}
              </Text>
              <Text style={s.sub}>{new Date(entry.at).toLocaleString()}</Text>
            </View>
          ))}
      </ScrollView>
    </View>
  );
}

export function Tickets({ client, live, summary, initialTicket }: Props) {
  const [offset, setOffset] = useState(0);
  const [selected, select] = useState(initialTicket);
  const load = useCallback(
    () => client.tickets(offset, selected),
    [client, offset, selected],
  );
  const { data: board, error } = useLive(load, live, "board");
  const [filter, setFilter] = useState("");

  const [edit, setEdit] = useState<{ ticket?: Ticket }>();
  const [failure, setFailure] = useState("");
  const [sending, setSending] = useState(false);
  const last = useRef<{ action: string; id: string }>(undefined);
  const busy = sending || live.status !== "online";
  function back() {
    select(undefined);
    setEdit(undefined);
    setFailure("");
    last.current = undefined;
  }
  async function save(action: Action) {
    if (busy) return;
    const value = JSON.stringify(action);
    if (last.current?.action !== value)
      last.current = { action: value, id: randomUUID() };
    setSending(true);
    try {
      await client.change(last.current.id, action);
      back();
    } catch (e) {
      setFailure(explain(e));
    } finally {
      setSending(false);
      live.refresh();
    }
  }
  const ticket = board?.tickets.find((item) => item.id === selected);
  const tickets =
    board?.tickets.filter((item) =>
      (item.title + " TASK-" + item.id)
        .toLowerCase()
        .includes(filter.trim().toLowerCase()),
    ) ?? [];
  const saveAction = (action: Action) => void save(action);
  return (
    <View style={s.flex}>
      {!!(failure || error) && <Text style={s.err}>{failure || error}</Text>}
      {selected && !ticket ? (
        <Header title={"TASK-" + selected} back={back} />
      ) : edit && board ? (
        <Editor
          ticket={edit.ticket}
          board={board}
          summary={summary}
          back={back}
          busy={busy}
          save={saveAction}
        />
      ) : ticket ? (
        <Details
          key={[ticket.id, ticket.version, ticket.position].join("-")}
          ticket={ticket}
          summary={summary}
          busy={busy}
          save={saveAction}
          back={back}
          edit={() => setEdit({ ticket })}
        />
      ) : (
        <ScrollView
          contentContainerStyle={s.body}
          keyboardShouldPersistTaps="handled"
        >
          <View style={s.row}>
            <Text style={[s.title, s.flex]}>{t.tickets}</Text>
            <Button
              compact
              primary
              icon="plus"
              title={t.newTicket}
              onPress={() => setEdit({})}
            />
          </View>
          <Field
            placeholder={t.search}
            value={filter}
            onChangeText={setFilter}
          />
          <View>
            {tickets.map((item, index) => (
              <View key={item.id}>
                {(index === 0 ||
                  Boolean(item.question) !==
                    Boolean(tickets[index - 1]?.question)) && (
                  <Text
                    style={[
                      s.label,
                      { color: item.question ? c.peach : c.muted },
                    ]}
                  >
                    {item.question ? t.needs : t.all}
                  </Text>
                )}
                <Pressable
                  accessibilityRole="button"
                  onPress={() => select(item.id)}
                  style={s.card}
                >
                  <View style={s.row}>
                    <Text style={[s.sub, s.flex]}>TASK-{item.id}</Text>
                    <Text style={{ color: item.question ? c.peach : c.mint }}>
                      {board?.statuses.find(
                        (status) => status.id === item.status,
                      )?.label ?? item.status}
                    </Text>
                  </View>
                  <Text style={s.text}>{item.title}</Text>
                  <Text numberOfLines={1} style={s.sub}>
                    {item.question?.text ??
                      summary.agents.find((a) => a.id === item.agentId)?.name ??
                      (item.agentId === "me" ? t.me : t.unassigned)}
                  </Text>
                </Pressable>
              </View>
            ))}
          </View>
          {!tickets.length && board && (
            <Text style={s.sub}>{filter ? t.noResult : t.none}</Text>
          )}
          <View style={s.row}>
            {offset > 0 && (
              <Button
                title={t.previous}
                onPress={() => setOffset(offset - 40)}
              />
            )}
            {board?.tickets.length === 40 && (
              <Button title={t.next} onPress={() => setOffset(offset + 40)} />
            )}
          </View>
        </ScrollView>
      )}
    </View>
  );
}
