import { useCallback, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { randomUUID } from "expo-crypto";
import { pendingCommand, type OfficeClient } from "@office-bot/client";
import type { Action, Board, Summary, Ticket } from "@office-bot/shared";
import { canAnswer } from "../../src/shared/work/decision";
import { revisionOf } from "../../src/shared/work/revision";
import { stageLabel } from "../../src/shared/work/stageLabels";
import { ticketLimits } from "../../src/shared/work/tickets";
import { useLive, type Live } from "./data";
import { Avatar, Button, Field, Header, c, s } from "./ui";
import { explain, t, ticketStages } from "./strings";

interface Props {
  client: OfficeClient;
  live: Live;
  summary: Summary;
  initialTicket?: number;
}
type Save = (action: Action) => void;

function statusName(id: string, label?: string) {
  return stageLabel(id, label, (stage) => ticketStages[stage]);
}

interface ChoiceProps {
  title: string;
  selected: boolean;
  onPress: () => void;
}

function Choice({ title, selected, onPress }: ChoiceProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [
        s.row,
        {
          gap: 6,
          minHeight: 44,
          maxWidth: "100%",
          paddingHorizontal: selected ? 9 : 20,
          borderRadius: 22,
          borderWidth: 1,
          borderColor: selected ? c.peach : c.line,
          backgroundColor: selected ? c.peach + "18" : "transparent",
          opacity: pressed ? 0.65 : 1,
        },
      ]}
    >
      {selected && <Feather name="check" size={16} color={c.peach} />}
      <Text
        style={[s.sub, { flexShrink: 1, color: selected ? c.peach : c.ink }]}
      >
        {title}
      </Text>
    </Pressable>
  );
}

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
            <Choice
              key={item.id ?? "none"}
              title={item.name}
              selected={agentId === item.id}
              onPress={() => setAgent(item.id)}
            />
          ))}
        </View>
        <Text style={s.label}>{t.status}</Text>
        <View style={s.wrap}>
          {board.statuses.map((item) => (
            <Choice
              key={item.id}
              title={statusName(item.id, item.label)}
              selected={item.id === status}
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
  status: string;
  summary: Summary;
  back: () => void;
  edit: () => void;
  save: Save;
  busy: boolean;
}

function Owner({ ticket, summary }: Pick<DetailsProps, "ticket" | "summary">) {
  const agent = summary.agents.find((item) => item.id === ticket.agentId);
  return (
    <View style={[s.row, { gap: 6 }]}>
      {agent ? (
        <Avatar index={agent.avatar} name={agent.name} size={25} />
      ) : (
        <Feather name="user" color={c.muted} size={15} />
      )}
      <Text numberOfLines={1} style={[s.sub, s.flex]}>
        {agent?.name ?? (ticket.agentId === "me" ? t.me : t.unassigned)}
      </Text>
    </View>
  );
}

function Details({
  ticket,
  status,
  summary,
  back,
  edit,
  save,
  busy,
}: DetailsProps) {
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
        <Owner ticket={ticket} summary={summary} />
        {!question && <Text style={s.sub}>{status}</Text>}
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
            <Text style={[s.name, { color: c.peach }]}>{status}</Text>
            <Text selectable style={s.text}>
              {question.text}
            </Text>
            <View style={s.wrap}>
              {question.suggestions.map((item) => (
                <Choice
                  key={item}
                  title={
                    (question.isOutput ||
                      question.requestType === "decision") &&
                    ["approve", "reject", "changes"].includes(item)
                      ? t[item as "approve" | "reject" | "changes"]
                      : item
                  }
                  selected={choice === item}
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

interface TicketRowProps {
  ticket: Ticket;
  summary: Summary;
  label: string;
  open: () => void;
}

function TicketRow({ ticket, summary, label, open }: TicketRowProps) {
  const attention = !!ticket.question;
  const done = ticket.status === "done";
  const tint = attention
    ? c.peach
    : done
      ? c.mint
      : ticket.status === "backlog"
        ? c.muted
        : c.lilac;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={open}
      style={({ pressed }) => [
        attention ? s.panel : s.card,
        { gap: 8, opacity: pressed ? 0.65 : 1 },
        attention && {
          marginTop: 12,
          backgroundColor: c.peach + "10",
          borderWidth: 1,
          borderColor: c.peach + "32",
        },
      ]}
    >
      <View style={s.row}>
        <Text style={[s.sub, { fontSize: 13 }]}>TASK-{ticket.id}</Text>
        <View style={s.flex} />
        <Feather
          size={15}
          name={attention ? "help-circle" : done ? "check-circle" : "circle"}
          color={tint}
        />
        <Text numberOfLines={1} style={[s.sub, { color: tint, flexShrink: 1 }]}>
          {attention ? t.respond : label}
        </Text>
      </View>
      <Text numberOfLines={3} style={s.name}>
        {ticket.title}
      </Text>
      {ticket.question ? (
        <Text numberOfLines={2} style={s.sub}>
          {ticket.question.text}
        </Text>
      ) : (
        <Owner ticket={ticket} summary={summary} />
      )}
    </Pressable>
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
  const [submission] = useState(() => pendingCommand(randomUUID));
  const busy = sending || live.status !== "online";
  function back() {
    select(undefined);
    setEdit(undefined);
    setFailure("");
    submission.clear();
  }
  async function save(action: Action) {
    if (busy) return;
    setSending(true);
    try {
      await client.change(submission.idFor(action), action);
      back();
    } catch (e) {
      setFailure(explain(e));
    } finally {
      setSending(false);
      live.refresh();
    }
  }
  const ticket = board?.tickets.find((item) => item.id === selected);
  const statusOf = (item: Ticket) =>
    statusName(
      item.status,
      board?.statuses.find((s) => s.id === item.status)?.label,
    );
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
          status={statusOf(ticket)}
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
          <View
            style={[
              s.row,
              {
                backgroundColor: c.panel,
                paddingHorizontal: 14,
                borderRadius: 16,
              },
            ]}
          >
            <Feather name="search" size={18} color={c.muted} />
            <Field
              style={[s.flex, { paddingHorizontal: 0 }]}
              placeholder={t.search}
              value={filter}
              onChangeText={setFilter}
              returnKeyType="search"
            />
          </View>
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
                <TicketRow
                  ticket={item}
                  summary={summary}
                  label={statusOf(item)}
                  open={() => select(item.id)}
                />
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
