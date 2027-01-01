import { StyleSheet, Text, View } from "react-native";
import type { DiscussionEntry, Summary, Ticket } from "@office-bot/shared";
import { failureLabel, t } from "../strings";
import { Markdown } from "../ui/Markdown";
import { colors, shared } from "../ui/theme";
import { nameFor, Owner, statusName } from "./TicketFields";

type Question = NonNullable<Ticket["question"]>;

export function suggestionLabel(question: Question, value: string) {
  if (
    (question.isOutput || question.requestType === "decision") &&
    (value === "approve" || value === "reject" || value === "changes")
  ) {
    return t[value];
  }

  return value;
}

function Materials({ files }: { files: Ticket["files"] }) {
  if (!files?.length) {
    return null;
  }

  return (
    <View style={shared.stack}>
      <Text style={shared.accent}>{t.files}</Text>
      {files.map((file) => (
        <Text key={file.id} selectable style={shared.text}>
          {file.name}
        </Text>
      ))}
    </View>
  );
}

const events = {
  comment: t.commentEvent,
  queued: t.queued,
  reply: t.replyEvent,
  handoff: t.handoff,
  result: t.result,
  pause: t.pauseEvent,
  assignment: t.assignment,
  denied: t.deniedEvent,
};

function eventName(entry: DiscussionEntry) {
  if ("reply" in entry) {
    return entry.isOutput ? t.result : t.question;
  }
  if (entry.kind === "assignment" && entry.text) {
    return t.command;
  }

  return events[entry.kind ?? "comment"];
}

interface EntryProps {
  entry: DiscussionEntry;
  agents: Summary["agents"];
}

export function Entry({ entry, agents }: EntryProps) {
  const question = "reply" in entry;
  const author = question ? entry.agentId : entry.authorId;
  const advisor = question ? entry.consultation : undefined;
  const responder = advisor && !advisor.escalation ? advisor.agentId : "me";
  const to = question ? responder : entry.toId;

  return (
    <View style={shared.stack}>
      {author !== undefined && (
        <Owner agentId={author ?? "me"} agents={agents} />
      )}
      <View style={shared.wrap}>
        <Text style={shared.accent}>
          {eventName(entry)}
          {to !== undefined && " → " + nameFor(to, agents)}
        </Text>
        {!!entry.at && (
          <Text style={shared.caption}>
            {new Date(entry.at).toLocaleString()}
          </Text>
        )}
      </View>
      {!!entry.text && <Markdown text={entry.text} />}
      {question && (
        <View style={styles.answer}>
          {!!advisor?.reason && <Markdown text={advisor.reason} />}
          <Owner agentId={responder} agents={agents} />
          <Text style={shared.caption}>
            {t.replyEvent}
            {entry.answeredAt &&
              " · " + new Date(entry.answeredAt).toLocaleString()}
          </Text>
          {!!entry.reply.choice && (
            <Text style={shared.accent} selectable>
              {suggestionLabel(entry, entry.reply.choice)}
            </Text>
          )}
          {!!entry.reply.comment && <Markdown text={entry.reply.comment} />}
          <Materials files={entry.reply.files} />
        </View>
      )}
    </View>
  );
}

function blockReason(ticket: Ticket) {
  if (ticket.reason) {
    return failureLabel(ticket.reason);
  }
  const last = ticket.activity.find(
    (item) => !("reply" in item) && item.kind !== "comment",
  );
  if (last && "kind" in last) {
    if (last.kind === "denied") {
      return t.deniedEvent;
    }
    if (last.kind === "pause" && last.authorId) {
      return t.handoffLimit;
    }
  }

  return t.pauseEvent;
}

function Report({ report }: { report: NonNullable<Ticket["report"]> }) {
  if (report.state === "sent") {
    return <Markdown text={report.text} />;
  }
  if (report.state === "failed") {
    return (
      <Text style={styles.error}>
        {t.deliveryError}
        {report.reason && " " + failureLabel(report.reason)}
      </Text>
    );
  }

  return (
    <Text style={shared.caption}>
      {report.state === "queued" ? t.queued : t.typing}
    </Text>
  );
}

interface ContextProps {
  ticket: Ticket;
  agents: Summary["agents"];
}

export function TicketContext({ ticket, agents }: ContextProps) {
  const { report, dependencies, activity } = ticket;
  const results = activity.filter((item) =>
    "reply" in item ? item.isOutput : item.kind === "result",
  );
  const result = results[0];
  const blocked = ticket.status === "blocked";
  const next = ticket.canResume ? t.tryResume : t.reviewDesktop;

  return (
    <>
      {(blocked || ticket.status === "waiting") && (
        <View style={shared.panel}>
          {blocked && <Text style={shared.accent}>{blockReason(ticket)}</Text>}
          {!!ticket.note && <Markdown text={ticket.note} />}
          <Text style={shared.name}>{t.nextStep}</Text>
          <Text style={shared.text}>{blocked ? next : t.waitFor}</Text>
        </View>
      )}
      {!!dependencies?.length && (
        <View style={shared.stack}>
          <Text style={shared.label}>{t.dependencies}</Text>
          {dependencies.map((dep) => (
            <Text key={dep.id} selectable style={shared.text}>
              TASK-{dep.id} ·{" "}
              {dep.status === "unknown"
                ? t.unknown
                : statusName(dep.status, dep.label)}{" "}
              · {dep.title}
            </Text>
          ))}
        </View>
      )}
      {result && !ticket.question?.isOutput && (
        <View style={styles.result}>
          <Text style={shared.heading}>
            {t.result} · {t.version} {ticket.outputVersion || results.length}
          </Text>
          <Entry entry={result} agents={agents} />
        </View>
      )}
      <Materials files={ticket.files} />
      {report && (
        <View style={shared.panel}>
          <Text style={shared.name}>
            {t.report}
            {ticket.creatorId && " · " + nameFor(ticket.creatorId, agents)}
          </Text>
          <Report report={report} />
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  result: { ...shared.panel, borderWidth: 1, borderColor: colors.peach + "60" },
  answer: {
    ...shared.stack,
    borderLeftWidth: 2,
    borderColor: colors.peach,
    paddingLeft: 12,
  },
  error: { ...shared.text, color: colors.coral },
});
