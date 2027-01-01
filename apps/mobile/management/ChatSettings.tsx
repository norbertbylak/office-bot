import { useCallback } from "react";
import { ActivityIndicator, Text } from "react-native";
import { useLive } from "../data";
import { t } from "../strings";
import { Sheet } from "../ui/Sheet";
import { colors, shared } from "../ui/theme";
import { Projects, Provider } from "./Agents";
import { useToolActions } from "./useToolActions";
import type { Tools } from "./types";

interface Props extends Pick<Tools, "client" | "live"> {
  thread: string;
  agentId: string;
  page: "projects" | "model";
  office: string;
  onClose: () => void;
}

export function ChatSettings({
  client,
  live,
  page,
  agentId,
  thread,
  office,
  onClose,
}: Props) {
  const load = useCallback(() => client.management(), [client]);
  const { data: state, ready, error } = useLive(load, live, "management");
  const title = page === "projects" ? t.selectProject : t.model;
  const { tools, failure } = useToolActions({
    client,
    live,
    office,
    title,
    state,
    busy: !ready,
    onSaved: onClose,
  });
  const member = state?.office.assignments.find(
    (item) => item.agent.id === agentId,
  );

  return (
    <Sheet title={title} onClose={onClose}>
      {!!(failure || error) && (
        <Text style={shared.caption}>{failure || error}</Text>
      )}
      {!state && !error && <ActivityIndicator color={colors.peach} />}
      {tools &&
        member &&
        (page === "projects" ? (
          <Projects {...tools} member={member} thread={thread} picker />
        ) : (
          <Provider {...tools} member={member} key={member.agent.provider} />
        ))}
      {state && !member && <Text style={shared.caption}>{t.removed}</Text>}
    </Sheet>
  );
}
