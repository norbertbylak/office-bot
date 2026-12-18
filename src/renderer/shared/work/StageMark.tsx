import {
  type LucideIcon,
  Circle,
  CircleCheck,
  CircleDashed,
  CircleDot,
  CirclePause,
  Hourglass,
  GitMerge,
  GitPullRequest,
  LoaderCircle,
  MessageCircleQuestion,
  MessagesSquare,
} from "lucide-react";
import { isBuiltInStage, type StageId } from "#shared/work/tickets";

const styles = {
  consulting: [MessagesSquare, "text-lilac"],
  question: [MessageCircleQuestion, "text-accent"],
  waiting: [Hourglass, "text-lilac"],
  backlog: [CircleDashed, "text-muted"],
  todo: [Circle, "text-muted"],
  running: [LoaderCircle, "text-accent motion-safe:animate-spin"],
  review: [GitPullRequest, "text-lilac"],
  merge: [GitMerge, "text-usage"],
  done: [CircleCheck, "text-usage"],
  blocked: [CirclePause, "text-coral"],
} as const satisfies Record<StageId, readonly [LucideIcon, string]>;

export function StageMark({ status }: { status: string }) {
  const [Icon, color] = isBuiltInStage(status)
    ? styles[status]
    : ([CircleDot, "text-muted"] as const);

  return <Icon size={15} className={color + " shrink-0"} />;
}
