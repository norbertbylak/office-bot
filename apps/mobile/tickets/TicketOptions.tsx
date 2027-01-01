import type { Summary, Board } from "@office-bot/shared";
import { t } from "../strings";
import { Option } from "../ui/Sheet";
import { Avatar } from "../ui/Avatar";
import { statusName } from "./TicketFields";
import { StageMark } from "./StageMark";

interface AssigneeProps {
  agents: Summary["agents"];
  value?: string | null;
  onSelect: (id: string | null) => void;
  unavailable?: string[];
}

export function Assignees({
  agents,
  value,
  onSelect,
  unavailable,
}: AssigneeProps) {
  return (
    <>
      <Option
        icon="user"
        title={t.me}
        selected={value === "me"}
        onPress={() => onSelect("me")}
      />
      <Option
        icon="user-minus"
        title={t.unassigned}
        selected={value === null}
        onPress={() => onSelect(null)}
      />
      {agents.map((a) => (
        <Option
          key={a.id}
          leading={<Avatar index={a.avatar} name={a.name} size={36} />}
          title={a.name}
          hint={unavailable?.includes(a.id) ? t.noProject : a.jobTitle}
          selected={value === a.id}
          onPress={() => onSelect(a.id)}
        />
      ))}
    </>
  );
}

interface GoalProps {
  goals: NonNullable<Board["goals"]>;
  value?: number | null;
  onSelect: (id: number) => void;
}

export function Goals({ goals, value, onSelect }: GoalProps) {
  return goals.map((goal) => (
    <Option
      key={goal.id}
      icon="target"
      title={goal.name}
      selected={value === goal.id}
      onPress={() => onSelect(goal.id)}
    />
  ));
}

interface StatusProps {
  statuses: Board["statuses"];
  value: string;
  onSelect: (id: string) => void;
}

export function Stages({ statuses, value, onSelect }: StatusProps) {
  return statuses.map(({ id, label }) => (
    <Option
      key={id}
      leading={<StageMark status={id} />}
      title={statusName(id, label)}
      selected={value === id}
      onPress={() => onSelect(id)}
    />
  ));
}
