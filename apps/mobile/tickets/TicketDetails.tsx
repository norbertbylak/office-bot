import type { ChatTarget } from "../offices/routes";
import { replyKey, type Drafts, useDraft } from "../drafts";
import { confirm } from "../ui/confirm";
import { explain } from "../strings";
import type { OfficeClient } from "@office-bot/client";
import { Uploads } from "./Uploads";
import type { Submit } from "./useSubmission";
import { useRef, useState } from "react";
import {
  FlatList,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from "react-native";
import type { DiscussionEntry, Summary, Ticket } from "@office-bot/shared";
import { canAnswer } from "../../../src/shared/work/decision";
import { revisionOf } from "../../../src/shared/work/revision";
import { ticketLimits } from "../../../src/shared/work/tickets";
import { t } from "../strings";
import { TicketInput } from "./TicketInput";
import { StageMark } from "./StageMark";
import { Option } from "../ui/Sheet";
import { Avatar } from "../ui/Avatar";
import { Button, Header } from "../ui/Controls";
import { Markdown } from "../ui/Markdown";
import { shared, colors, avatarSize } from "../ui/theme";
import { Comment } from "./Comment";
import { Entry, suggestionLabel, TicketContext } from "./Discussion";
import { Choice, Owner, ownerId } from "./TicketFields";

interface TicketProps {
  ticket: Ticket;
  busy: boolean;
  onSave: Submit;
}

interface TicketActionProps extends TicketProps {
  management: boolean;
}

function TicketAction({ ticket, busy, onSave, management }: TicketActionProps) {
  const current = revisionOf(ticket);

  const scope = "TASK-" + ticket.id + " · " + ticket.title;
  if (
    ticket.status === "consulting" ||
    ticket.reportFailed ||
    ticket.revisionFailed
  ) {
    if (!management) {
      return null;
    }
    const recovery = ticket.revisionFailed ? "retryRevision" : "takeQuestion";
    const type = ticket.reportFailed ? "retryReport" : recovery;
    const title = {
      retryReport: t.report,
      retryRevision: t.revision,
      takeQuestion: t.take,
    }[type];

    return (
      <Button
        title={title}
        disabled={busy}
        onPress={() =>
          confirm(title, ticket.title, () => onSave({ type, current }))
        }
      />
    );
  }
  const { operation, reason } = ticket;
  if (!operation) {
    return reason ? (
      <Text style={shared.caption}>
        {reason === "approval" ? t.reviewLocked : t[reason]}
      </Text>
    ) : null;
  }
  const label = {
    queue: t.start,
    pauseTicket: t.pause,
    resumeTicket: t.resume,
  }[operation];

  return (
    <Button
      title={label}
      disabled={busy}
      icon={operation === "pauseTicket" ? "pause" : "play"}
      onPress={() =>
        confirm(
          scope,
          operation === "pauseTicket" ? t.pause : t.startWork,
          () =>
            onSave(
              operation === "queue"
                ? { type: "queue", tickets: [current] }
                : { type: operation, current },
            ),
        )
      }
    />
  );
}
type Question = NonNullable<Ticket["question"]>;

function consequence(question: Question, choice: string | null) {
  if (choice === "reject") {
    return question.workflow ? t.cancelFlow : t.block;
  }
  if (choice === "approve" && question.isOutput) {
    return question.workflow ? t.advance : t.complete;
  }

  return choice === "changes" ? t.revise : t.returnAgent;
}

interface ReplyProps extends TicketProps {
  drafts: Drafts;
  agents: Summary["agents"];
}

interface TicketReplyProps extends ReplyProps {
  commenting: boolean;
  onEditorLayout: (event: LayoutChangeEvent) => void;
  onFocus: () => void;
  onBlur: () => void;
}

function TicketReply({
  ticket,
  commenting,
  drafts,
  busy,
  onSave,
  agents,
  onEditorLayout,
  onFocus,
  onBlur,
}: TicketReplyProps) {
  const key = replyKey(ticket);
  const [draft, setDraft] = useDraft(drafts, key);
  const { comment, choice, uploads } = draft ?? { choice: null, comment: "" };
  const { question } = ticket;
  if (!question) {
    return null;
  }
  const decision = question.isOutput || question.requestType === "decision";
  const reply = { choice, comment };
  function submit() {
    if (!question) {
      return;
    }
    const send = () =>
      onSave(
        {
          type: "answerTicket",
          current: revisionOf(ticket),
          question: question.id,
          reply,
          files: uploads?.length ? uploads : undefined,
        },
        key,
      );
    if (decision && choice) {
      confirm(
        "TASK-" +
          ticket.id +
          " · " +
          ticket.title +
          " · v" +
          (question.outputVersion ?? ticket.version),
        suggestionLabel(question, choice) +
          " · " +
          consequence(question, choice),
        send,
        choice === "reject",
        choice === "approve"
          ? t.confirmApprove
          : suggestionLabel(question, choice),
      );
    } else {
      send();
    }
  }

  return (
    <>
      <View style={styles.question}>
        {question.isOutput && (
          <Text style={shared.heading}>
            {t.result} · {t.version} {ticket.outputVersion ?? 1}
          </Text>
        )}
        {question.agentId && (
          <Owner agentId={question.agentId} agents={agents} />
        )}
        <Markdown text={question.text} />
        {!!question.consultation?.reason && (
          <Markdown text={question.consultation.reason} />
        )}
        {!commenting && (
          <View style={shared.wrap}>
            {question.suggestions.map((item) => (
              <Choice
                key={item}
                title={suggestionLabel(question, item)}
                selected={choice === item}
                onPress={() =>
                  setDraft({
                    comment,
                    uploads,
                    choice: choice === item ? null : item,
                  })
                }
              />
            ))}
          </View>
        )}
      </View>
      {!commenting && (
        <View onLayout={onEditorLayout}>
          <TicketInput
            input={{
              onFocus,
              onBlur,
              value: comment,
              onChangeText: (value) =>
                setDraft({ comment: value, choice, uploads }),
              placeholder: t.answer,
              maxLength: ticketLimits.reply,
            }}
            title={
              decision && choice ? suggestionLabel(question, choice) : t.respond
            }
            showLabel={!!(decision && choice)}
            busy={busy}
            valid={canAnswer(question, { ...reply, files: uploads })}
            onSend={submit}
          >
            {question.acceptsFiles && (
              <Uploads
                files={uploads}
                disabled={busy}
                onChange={(files) => setDraft({ ...reply, uploads: files })}
              />
            )}
            {question.isOutput && choice === "changes" && !comment.trim() && (
              <Text style={shared.caption}>{t.required}</Text>
            )}
          </TicketInput>
        </View>
      )}
    </>
  );
}

interface TicketDetailsProps extends ReplyProps {
  management: boolean;
  status: string;
  goal?: string;
  onBack: () => void;
  onEdit: () => void;
  onChat: (target: ChatTarget) => void;
  onOpen: (id: number) => void;
  office: string;
  client: OfficeClient;
}

export function TicketDetails({
  management,
  ticket,
  status,
  goal,
  agents,
  onBack,
  onEdit,
  onChat,
  onOpen,
  client,
  office,
  drafts,
  onSave,
  busy,
}: TicketDetailsProps) {
  const [commenting, setCommenting] = useState<string>();
  const showComment = !!ticket.question && commenting === replyKey(ticket);
  const [opened] = useState(ticket.version);
  const [failure, setFailure] = useState("");
  async function showFolder() {
    try {
      const { revision } = await client.management();
      await client.manage(
        { type: "showTicketFolder", id: ticket.id },
        revision,
      );
      setFailure("");
    } catch (error) {
      setFailure(explain(error));
    }
  }
  const list = useRef<FlatList<DiscussionEntry>>(null);
  const discussionTop = useRef(0);
  const editorBottom = useRef(0);
  const viewport = useRef(0);
  const [editing, setEditing] = useState(false);

  function revealEditor() {
    list.current?.scrollToOffset({
      offset: Math.max(0, editorBottom.current + 58 - viewport.current),
      animated: false,
    });
  }

  function focusEditor() {
    setEditing(true);
    revealEditor();
  }

  function measureEditor({ nativeEvent }: LayoutChangeEvent) {
    editorBottom.current = nativeEvent.layout.y + nativeEvent.layout.height;
    if (editing) {
      revealEditor();
    }
  }

  const commentBox = ticket.canComment && (
    <View onLayout={measureEditor}>
      <Comment
        drafts={drafts}
        agents={agents}
        ticket={ticket}
        busy={busy}
        onSave={onSave}
        onFocus={focusEditor}
        onBlur={() => setEditing(false)}
      />
    </View>
  );

  return (
    <View style={shared.flex}>
      <Header title={"TASK-" + ticket.id} back={onBack}>
        {!!ticket.activity.length && (
          <Button
            compact
            title={t.latest}
            icon="message-square"
            onPress={() =>
              list.current?.scrollToOffset({ offset: discussionTop.current })
            }
          />
        )}
        {ticket.editable && (
          <Button compact title={t.edit} icon="edit-2" onPress={onEdit} />
        )}
      </Header>
      <FlatList
        ref={list}
        data={ticket.activity.slice().reverse()}
        // The keyboard can shrink the list after the initial focus scroll.
        onLayout={({ nativeEvent }) => {
          viewport.current = nativeEvent.layout.height;
          if (editing) {
            revealEditor();
          }
        }}
        maintainVisibleContentPosition={
          editing ? undefined : { minIndexForVisible: 0 }
        }
        contentContainerStyle={styles.list}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        keyExtractor={(entry, index) =>
          "reply" in entry
            ? "q" + entry.id
            : String(ticket.activity.length - index) + ":" + entry.at
        }
        ListHeaderComponent={
          <View
            style={shared.body}
            onLayout={({ nativeEvent }) => {
              discussionTop.current = nativeEvent.layout.height;
            }}
          >
            <Text selectable style={styles.title}>
              {ticket.title}
            </Text>
            <View style={shared.row}>
              <StageMark status={ticket.status} />
              <Text style={[shared.caption, shared.shrink]}>{status}</Text>
              <View style={shared.flex}>
                <Owner agentId={ownerId(ticket)} agents={agents} />
              </View>
            </View>
            {!!goal && (
              <Text style={shared.caption}>
                {t.goal} · {goal}
              </Text>
            )}
            {ticket.question && opened !== ticket.version && (
              <Text style={shared.caption}>{t.updated}</Text>
            )}
            {ticket.question ? (
              <TicketReply
                key={replyKey(ticket)}
                drafts={drafts}
                agents={agents}
                ticket={ticket}
                commenting={showComment}
                onEditorLayout={measureEditor}
                onFocus={focusEditor}
                onBlur={() => setEditing(false)}
                busy={busy}
                onSave={onSave}
              />
            ) : null}
            {showComment && commentBox}
            {ticket.question && ticket.canComment && (
              <Text
                accessibilityRole="button"
                style={styles.toggle}
                onPress={() => {
                  setEditing(false);
                  setCommenting(showComment ? undefined : replyKey(ticket));
                }}
              >
                {showComment ? t.replyInstead : t.commentInstead}
              </Text>
            )}
            <TicketContext
              client={client}
              onTicket={onOpen}
              ticket={ticket}
              agents={agents}
            />
            {!!ticket.description && (
              <Markdown onTicket={onOpen} text={ticket.description} />
            )}
            {!!ticket.chats.length && (
              <Text style={shared.label}>{t.related}</Text>
            )}
            {ticket.chats.map(({ thread, agentId, title }) => {
              const agent = agents.find((item) => item.id === agentId);

              return (
                agent && (
                  <Option
                    key={thread}
                    leading={
                      <Avatar
                        index={agent.avatar}
                        name={agent.name}
                        size={avatarSize.author}
                      />
                    }
                    title={title || agent.name}
                    hint={title ? agent.name : undefined}
                    onPress={() => onChat({ agent, thread })}
                  />
                )
              );
            })}
            {management && ticket.worktree && (
              <Button
                title={t.folder}
                disabled={busy}
                onPress={() =>
                  confirm(
                    t.folder,
                    "TASK-" + ticket.id,
                    () => void showFolder(),
                  )
                }
              />
            )}
            {!!failure && <Text style={shared.error}>{failure}</Text>}
            <TicketAction
              management={management}
              ticket={ticket}
              busy={busy}
              onSave={onSave}
            />
            {!ticket.question && commentBox}
            {!!ticket.activity.length && (
              <Text style={shared.label}>
                {t.activity} · {ticket.activity.length}
              </Text>
            )}
          </View>
        }
        ListFooterComponent={
          management ? (
            <View style={shared.body}>
              {ticket.canDelete === false && (
                <Text style={shared.caption}>{t.locked}</Text>
              )}
              <Option
                danger
                title={t.remove}
                icon="trash-2"
                disabled={busy || ticket.canDelete === false}
                onPress={() =>
                  confirm(
                    office + " · TASK-" + ticket.id,
                    ticket.title + "\n" + t.removeTicket,
                    () =>
                      onSave({
                        type: "deleteTicket",
                        current: revisionOf(ticket),
                        position: ticket.position,
                      }),
                    true,
                  )
                }
              />
            </View>
          ) : undefined
        }
        renderItem={({ item }) => (
          <View style={styles.entry}>
            <Entry
              client={client}
              ticket={ticket.id}
              onTicket={onOpen}
              entry={item}
              agents={agents}
            />
          </View>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  list: { paddingBottom: 20 },
  title: { ...shared.title, fontSize: 23, letterSpacing: -0.6 },
  question: {
    ...shared.panel,
    backgroundColor: colors.peach + "0C",
    borderColor: colors.peach + "42",
    borderWidth: StyleSheet.hairlineWidth,
  },
  toggle: {
    ...shared.caption,
    alignSelf: "center",
    paddingVertical: 12,
    paddingHorizontal: 10,
    marginVertical: -9,
  },
  entry: { ...shared.card, marginHorizontal: 20 },
});
