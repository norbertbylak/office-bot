import type { DesktopAction } from "../../../src/shared/chat/desktop";
import { confirm } from "../ui/confirm";
import type { TurnReview } from "../../../src/shared/chat/review";
import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  StyleSheet,
  Text,
  View,
} from "react-native";
import type { OfficeClient } from "@office-bot/client";
import type { Conversation, Summary } from "@office-bot/shared";
import { useLive, type Live } from "../data";
import { t, explain } from "../strings";
import { Avatar } from "../ui/Avatar";
import { Button, Header } from "../ui/Controls";
import { colors, shared } from "../ui/theme";
import { Composer } from "./Composer";
import type { ChatAddress, Drafts } from "../drafts";
import { HistoryFooter } from "./HistoryFooter";
import { useHistory } from "./useHistory";

type Agent = Summary["agents"][number];

import { Markdown, Message } from "../ui/Markdown";

export type SelectedChat = Pick<ChatAddress, "thread" | "location"> & {
  agent: Agent;
  view?: Conversation;
  focus?: string;
};

interface TurnProps {
  focused: boolean;
  onTicket: (id: number) => void;
  agent: Agent;
  turn: Conversation["turns"][number];
  client: OfficeClient;
  thread: string;
  ready: boolean;
  onProposal?: (proposal: DesktopAction) => void;
}

function Turn({
  agent,
  turn,
  focused,
  onTicket,
  client,
  thread,
  ready,
  onProposal,
}: TurnProps) {
  const [failure, setFailure] = useState("");
  const [review, setReview] = useState<TurnReview>();
  const [details, show] = useState(false);
  async function act(retry: boolean) {
    try {
      setFailure("");
      if (retry) {
        const { revision } = await client.management();
        await client.manage(
          { type: "retry", agentId: agent.id, thread, id: turn.id },
          revision,
        );
      } else {
        setReview(
          (await client.call("reviewTurn", [
            agent.id,
            thread,
            turn.id,
          ])) as TurnReview,
        );
      }
    } catch (error) {
      setFailure(explain(error));
    }
  }

  return (
    <View style={[styles.turn, focused && styles.focus]}>
      {!!(turn.text || turn.files.length) && (
        <View style={styles.message}>
          {turn.files.map((file) => (
            <Text key={file.name} style={shared.caption}>
              {file.name}
            </Text>
          ))}
          {!!turn.text && <Message text={turn.text} onTicket={onTicket} />}
        </View>
      )}
      <View style={styles.reply}>
        <View style={shared.row}>
          <Avatar name={agent.name} index={agent.avatar} size={28} />
          <Text style={shared.name}>{agent.name}</Text>
        </View>
        {!!turn.reply && <Markdown text={turn.reply} onTicket={onTicket} />}
        {(["ticketIds", "created", "updated"] as const).map(
          (kind) =>
            turn[kind].length > 0 && (
              <View key={kind} style={shared.wrap}>
                {turn[kind].map((id) => (
                  <Button
                    key={id}
                    title={
                      {
                        ticketIds: "",
                        updated: t.ticketUpdated + " · ",
                        created: t.created + " · ",
                      }[kind] +
                      "TASK-" +
                      id
                    }
                    onPress={() => onTicket(id)}
                  />
                ))}
              </View>
            ),
        )}
        {turn.status === "complete" &&
          !turn.reply &&
          !turn.created.length &&
          !turn.updated.length && (
            <Text style={shared.caption}>{t.finished}</Text>
          )}
        {!!turn.steps?.length && (
          <Button title={t.activity} onPress={() => show(!details)} />
        )}
        {(details || turn.status === "running") &&
          turn.steps?.map((step) => (
            <Text key={step.id} selectable style={shared.caption}>
              {step.kind} · {step.detail}
            </Text>
          ))}
        {onProposal &&
          turn.status === "complete" &&
          turn.steps?.map(
            ({ id, desktopAction }) =>
              desktopAction && (
                <Button
                  key={id}
                  title={[t.tools, desktopAction.action, desktopAction.target]
                    .filter(Boolean)
                    .join(" · ")}
                  disabled={!ready}
                  onPress={() => onProposal(desktopAction)}
                />
              ),
          )}
        {turn.review && (
          <Button
            title={t.review}
            disabled={!ready}
            onPress={() => void act(false)}
          />
        )}
        {review?.files.map((file) => (
          <Text key={file.path} selectable style={shared.caption}>
            {file.path + "\n" + file.blocks.map((b) => b.text).join("")}
          </Text>
        ))}
        {turn.retry && (
          <Button
            title={t.retry}
            disabled={!ready}
            onPress={() =>
              confirm(
                agent.name,
                t.retryTurn + "\n" + turn.text,
                () => void act(true),
              )
            }
          />
        )}
        {!!failure && <Text style={shared.error}>{failure}</Text>}
        {turn.status === "running" && (
          <Text style={shared.caption}>{t.typing}</Text>
        )}
        {!["complete", "running"].includes(turn.status) && (
          <Text style={shared.caption}>
            {turn.status === "denied"
              ? t.deniedTurn
              : t.failedReply + " · " + turn.status}
          </Text>
        )}
      </View>
    </View>
  );
}

function EmptyChat({ agent }: { agent: Agent }) {
  return (
    <View style={styles.empty}>
      <Avatar index={agent.avatar} name={agent.name} size={74} />
      <Text style={shared.heading}>{agent.name}</Text>
      {!!agent.jobTitle && <Text style={shared.caption}>{agent.jobTitle}</Text>}
    </View>
  );
}

interface ChatThreadProps {
  client: OfficeClient;
  live: Live;
  selected: SelectedChat;
  onBack: () => void;
  onStart: () => void;
  onTicket: (id: number) => void;
  officeReady: boolean;
  agents: Summary["agents"];
  onTools: (proposal?: DesktopAction) => void;
  drafts: Drafts;
}

export function ChatThread({
  client,
  live,
  selected,
  onBack,
  onStart,
  onTicket,
  onTools,
  officeReady,
  agents,
  drafts,
}: ChatThreadProps) {
  const { agent, thread } = selected;
  const [extras, showExtras] = useState(false);
  function openProposal(proposal: DesktopAction) {
    if (proposal.action === "chooseFiles") {
      showExtras(true);
    } else {
      onTools(proposal);
    }
  }
  const load = useCallback(
    () => client.chat(agent.id, thread),
    [client, agent.id, thread],
  );
  const {
    data,
    error,
    ready: threadReady,
  } = useLive(load, live, "chat:" + agent.id);
  const ready = officeReady && threadReady;
  const [focus, setFocus] = useState(selected.focus);
  const location = data?.location ?? selected.location;
  const subtitle =
    location.kind === "project" ? location.name : t[location.kind];

  return (
    <View style={shared.flex}>
      <Header
        back={onBack}
        title={agent.name}
        avatar={agent.avatar}
        subtitle={subtitle}
      >
        <Button
          title={t.projects}
          icon="folder"
          compact
          onPress={() => onTools()}
        />
        <Button title={t.fresh} icon="edit" compact onPress={onStart} />
      </Header>
      {!data && !error && live.status === "online" && (
        <ActivityIndicator color={colors.mint} />
      )}
      <Timeline
        ready={ready}
        onProposal={openProposal}
        key={focus ?? "latest"}
        selected={selected}
        client={client}
        data={focus ? selected.view : (data ?? selected.view)}
        focus={focus}
        onTicket={onTicket}
      />
      {!!focus && (
        <Button
          title={t.latestMessages}
          icon="arrow-down"
          onPress={() => setFocus(undefined)}
        />
      )}
      {!!error && (
        <Text style={shared.error} onPress={() => live.refresh()}>
          {error} · {t.retry}
        </Text>
      )}
      <Composer
        client={client}
        live={live}
        agentId={agent.id}
        thread={thread}
        locationId={location.id}
        agents={agents}
        extras={extras}
        showExtras={showExtras}
        conversation={
          officeReady &&
          (threadReady || data?.turns.at(-1)?.status === "running")
            ? data
            : undefined
        }
        onSent={() => setFocus(undefined)}
        drafts={drafts}
      />
    </View>
  );
}

interface TimelineProps extends Pick<
  ChatThreadProps,
  "client" | "selected" | "onTicket"
> {
  data?: Conversation;
  ready: boolean;
  onProposal: (proposal: DesktopAction) => void;
  focus?: string;
}

function Timeline({
  client,
  selected,
  data,
  focus,
  onTicket,
  ready,
  onProposal,
}: TimelineProps) {
  const { agent, thread } = selected;
  const { rows, ...history } = useHistory(
    data?.turns.slice().reverse() ?? [],
    !!data?.more,
    async (before) => {
      const page = await client.chat(agent.id, thread, false, before);

      return { rows: page.turns.reverse(), more: page.more };
    },
  );

  return (
    <FlatList
      inverted={rows.length > 0}
      keyboardDismissMode="on-drag"
      keyboardShouldPersistTaps="handled"
      data={rows}
      ListFooterComponent={
        history.hasMore || history.error ? (
          <HistoryFooter {...history} />
        ) : undefined
      }
      ListEmptyComponent={<EmptyChat agent={agent} />}
      keyExtractor={(turn) => turn.id}
      contentContainerStyle={shared.body}
      renderItem={({ item }) => (
        <Turn
          turn={item}
          thread={thread}
          ready={ready}
          client={client}
          onProposal={
            !focus && item.id === data?.turns.at(-1)?.id
              ? onProposal
              : undefined
          }
          agent={agent}
          focused={focus === item.id}
          onTicket={onTicket}
        />
      )}
    />
  );
}

const styles = StyleSheet.create({
  focus: { borderLeftWidth: 2, borderLeftColor: colors.mint, paddingLeft: 10 },
  turn: { gap: 14 },
  message: {
    ...shared.panel,
    alignSelf: "flex-end",
    maxWidth: "90%",
    borderBottomRightRadius: 4,
    backgroundColor: colors.peach + "1c",
  },
  reply: { gap: 5 },
  empty: { ...shared.center, gap: 10, paddingVertical: 30 },
});
