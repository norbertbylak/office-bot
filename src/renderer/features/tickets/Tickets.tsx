import { MarkdownReply } from "../../shared/markdown/MarkdownReply";
import { officeOwnerId } from "#shared/office/team";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  CircleCheck,
  Target,
  UsersRound,
  UserRoundMinus,
  ChevronDown,
  Play,
  Plus,
  Search,
  SlidersHorizontal,
  UserRound,
  Ticket as TicketIcon,
  Tickets as TicketsIcon,
} from "lucide-react";
import { goalChoices } from "./GoalSelect";
import { remainingDependencies } from "#shared/work/dependencies";
import { outputVersion, ownerReply } from "#shared/work/decision";
import {
  assignedToMe,
  pendingQuestion,
  rejected,
  ticketLocked,
  type Ticket,
} from "#shared/work/tickets";
import { revisionOf } from "#shared/work/revision";
import { editableFields } from "./editableFields";
import { movableStage, ticketGroups } from "./ticketGroups";
import { Planner } from "./Planner";
import { Button, IconButton } from "../../ui/Controls";
import { PetPortrait } from "../../shared/avatars/PetPortrait";
import {
  Heading,
  useWorkAction,
  WorkError,
  contentStyle,
  pageStyle,
  type WorkProps,
} from "../../shared/work/WorkUI";
import { agentChoices, WorkSelect } from "../../shared/work/WorkSelect";
import { stageLabel } from "../../shared/work/stageLabel";
import { StageMark } from "../../shared/work/StageMark";
import { StatusEditor } from "./editor/StatusEditor";
import { TicketEditor } from "./editor/TicketEditor";

interface TicketsProps extends Pick<
  WorkProps,
  "assignments" | "locations" | "board" | "onChat" | "Review"
> {
  onPlan: (agentId: string) => void;
}

export function Tickets({
  assignments,
  locations,
  board,
  onPlan,
  Review,
  onChat,
}: TicketsProps) {
  const { t } = useTranslation();
  const [editor, setEditor] = useState<Ticket | "new" | "statuses">();
  const [dragged, setDragged] = useState<Ticket>();
  const move = useWorkAction();
  const [search, setSearch] = useState("");
  const [agentId, setAgentId] = useState("");
  const [done, setDone] = useState(false);
  const [goalId, setGoalId] = useState<number | null>(null);
  const goals = board.goals;
  const byGoal = new Map(goals.map((goal) => [goal.id, goal.name]));
  const { groups, open, completed, result } = ticketGroups(board, {
    goalId,
    search,
    agentId,
    done,
  });
  const members = new Map(
    assignments.map((member) => [member.agent.id, member]),
  );
  const byId = new Map(board.tickets.map((ticket) => [ticket.id, ticket]));
  const onClose = () => setEditor(undefined);

  return (
    <section className={pageStyle}>
      <div className={contentStyle}>
        <Heading icon={TicketIcon} title={t("jobs.tickets")}>
          <Planner assignments={assignments} onPlan={onPlan} />
          <IconButton
            label={t("jobs.settings")}
            onClick={() => setEditor("statuses")}
          >
            <SlidersHorizontal />
          </IconButton>
          <Button tone="primary" onClick={() => setEditor("new")}>
            <Plus />
            {t("jobs.newTask")}
          </Button>
        </Heading>
        {!board.tickets.length && (
          <div className="flex flex-col items-center gap-3 rounded-3xl border border-line/60 bg-panel/60 px-6 py-16 text-center">
            <TicketsIcon
              size={42}
              strokeWidth={1.25}
              className="mb-2 -rotate-12 text-accent"
            />
            <h2 className="font-semibold">{t("jobs.empty")}</h2>
            <p className="max-w-xs text-sm text-muted">
              {t("jobs.emptyDetail")}
            </p>
          </div>
        )}
        {board.tickets.length > 0 && (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex rounded-lg bg-panel p-1 text-xs">
                {([false, true] as const).map((value) => (
                  <button
                    type="button"
                    key={String(value)}
                    aria-pressed={done === value}
                    className="rounded-md px-3 py-1.5 text-muted aria-pressed:bg-hover aria-pressed:text-ink"
                    onClick={() => setDone(value)}
                  >
                    {t(value ? "jobs.done" : "jobs.open")}{" "}
                    <span className="ml-1 text-muted">
                      {value ? completed : open}
                    </span>
                  </button>
                ))}
              </div>
              <label className="flex min-w-36 flex-1 items-center gap-2 rounded-lg border border-line/80 px-3 py-2 text-xs text-muted focus-within:border-muted">
                <Search size={15} />
                <input
                  aria-label={t("jobs.search")}
                  placeholder={t("jobs.search")}
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  className="min-w-0 flex-1 text-ink focus-visible:outline-none"
                />
              </label>
              {goals.length > 0 && (
                <div className="w-40">
                  <WorkSelect
                    compact
                    label={t("jobs.goal")}
                    value={String(goalId ?? "")}
                    onChange={(value) => setGoalId(Number(value) || null)}
                    choices={[
                      {
                        value: "",
                        label: t("jobs.allGoals"),
                        icon: <Target size={16} />,
                      },
                      ...goalChoices(goals),
                    ]}
                  />
                </div>
              )}
              <div className="w-40">
                <WorkSelect
                  compact
                  label={t("jobs.assignee")}
                  value={agentId}
                  onChange={setAgentId}
                  choices={[
                    {
                      value: "",
                      label: t("jobs.all"),
                      icon: <UsersRound size={16} />,
                    },
                    {
                      value: officeOwnerId,
                      label: t("jobs.myTickets"),
                      icon: <UserRound size={16} />,
                    },
                    {
                      value: "-",
                      label: t("station.unassigned"),
                      icon: <UserRoundMinus size={16} />,
                    },
                    ...agentChoices(assignments),
                  ]}
                />
              </div>
            </div>
            {result && (
              <div className="flex flex-col items-center gap-3 rounded-2xl border border-line/60 bg-panel/60 px-4 py-9 text-center">
                <CircleCheck
                  size={30}
                  strokeWidth={1.5}
                  className="text-usage"
                />
                <h2 className="font-semibold">{t("jobs.caughtUp")}</h2>
                <p className="max-w-full truncate text-sm text-muted">
                  TASK-{result.id} · {result.title}
                </p>
                <Button
                  onClick={() =>
                    result.chat ? onChat(result.chat) : setEditor(result)
                  }
                >
                  {t("jobs.viewResult")}
                </Button>
              </div>
            )}
            {groups.every((group) => !group.items.length) && !result && (
              <p className="py-10 text-center text-sm text-muted">
                {t("jobs.none")}
              </p>
            )}
          </>
        )}
        {move.error && <WorkError />}
        <div className="grid min-w-0 grid-cols-1 gap-4">
          {groups.map(({ id, label, items }) => {
            const target = movableStage(id);
            const accepts =
              target && dragged && dragged.status !== id && !move.pending;

            return (
              <details
                open
                key={id}
                className={
                  "group min-w-0 rounded-2xl " +
                  (accepts
                    ? "outline-2 outline-offset-2 outline-accent/70"
                    : "")
                }
                onDragOver={(event) => {
                  if (!accepts) {
                    return;
                  }
                  event.preventDefault();
                  event.dataTransfer.dropEffect = "move";
                }}
                onDrop={(event) => {
                  if (
                    !accepts ||
                    event.dataTransfer.getData(
                      "application/x-office-ticket",
                    ) !== String(dragged.id)
                  ) {
                    return;
                  }
                  event.preventDefault();
                  move.submit({
                    type: "ticket",
                    current: revisionOf(dragged),
                    draft: { ...editableFields(dragged), status: id },
                  });
                  setDragged(undefined);
                }}
              >
                <summary className="mb-2 flex list-none items-center gap-2 text-[13px] font-medium">
                  <ChevronDown
                    size={14}
                    className="text-muted transition-transform group-not-open:-rotate-90"
                  />
                  <StageMark status={id} />
                  {stageLabel(t, id, label)}
                  <span className="text-xs text-muted">{items.length}</span>
                </summary>
                <div className="divide-y divide-line/50 overflow-hidden rounded-2xl border border-line/60 bg-panel">
                  {!items.length && (
                    <p className="px-4 py-4 text-xs text-muted">
                      {t("jobs.dropTicket")}
                    </p>
                  )}
                  {items.map((item) => {
                    const question =
                      item.status === "consulting"
                        ? item.questions?.at(-1)
                        : pendingQuestion(item);
                    const member = item.agentId
                      ? members.get(item.agentId)
                      : undefined;
                    const goal =
                      item.goalId && !goalId
                        ? byGoal.get(item.goalId)
                        : undefined;
                    const sender = members.get(
                      ownerReply(item)?.authorId ?? "",
                    );

                    return (
                      <div
                        key={item.id}
                        className="flex items-center hover:bg-raised focus-within:bg-raised"
                      >
                        <button
                          type="button"
                          draggable={
                            target && !ticketLocked(item) && !move.pending
                          }
                          onDragStart={(event) => {
                            if (!target || ticketLocked(item) || move.pending) {
                              event.preventDefault();

                              return;
                            }
                            event.dataTransfer.effectAllowed = "move";
                            event.dataTransfer.setData(
                              "application/x-office-ticket",
                              String(item.id),
                            );
                            setDragged(item);
                          }}
                          onDragEnd={() => setDragged(undefined)}
                          onClick={() => setEditor(item)}
                          className="flex min-w-0 flex-1 items-center gap-3 px-3 py-3 text-left focus-visible:-outline-offset-2 @md:px-4"
                        >
                          <span className="shrink-0 font-mono text-[11px] text-muted">
                            TASK-{item.id}
                          </span>
                          <span className="min-w-0 flex-1 text-sm font-medium">
                            <span className="block truncate">{item.title}</span>
                            {sender && (
                              <span className="mt-1 block truncate text-xs font-normal text-accent">
                                {t("jobs.replyFrom", {
                                  name: sender.agent.name,
                                })}
                              </span>
                            )}
                            {item.report?.state === "failed" && (
                              <span className="mt-1 block truncate text-xs text-accent">
                                {t("jobs.reportFailed")}
                              </span>
                            )}
                            {item.status === "waiting" && (
                              <span className="mt-1 block truncate text-xs font-normal text-lilac">
                                {t("jobs.waitingFor", {
                                  tickets: remainingDependencies(
                                    item.dependsOn,
                                    (id) => byId.get(id),
                                  )
                                    .map((id) => "TASK-" + id)
                                    .join(", "),
                                })}
                              </span>
                            )}
                            {question && (
                              <span className="mt-1 block truncate text-xs font-normal text-muted">
                                {question.isOutput ? (
                                  [
                                    t("jobs.approval"),
                                    members.get(question.agentId)?.agent.name,
                                    t("jobs.revision", {
                                      number: String(outputVersion(item)),
                                    }),
                                  ]
                                    .filter(Boolean)
                                    .join(" · ")
                                ) : (
                                  <MarkdownReply inline text={question.text} />
                                )}
                              </span>
                            )}
                          </span>
                          {item.approval && item.status === "done" && (
                            <span className="text-xs text-muted">
                              {t(
                                item.approval.cancelled
                                  ? "jobs.cancelled"
                                  : "jobs.approved",
                              )}
                            </span>
                          )}
                          {rejected(item) && (
                            <span className="text-xs text-coral">
                              {t("jobs.rejected")}
                            </span>
                          )}
                          {assignedToMe(item) && (
                            <span className="flex items-center gap-1.5 rounded-full bg-accent/10 px-2 py-1 text-xs text-accent">
                              <UserRound size={13} />
                              {t("jobs.me")}
                            </span>
                          )}
                          {member && (
                            <span
                              className="flex items-center gap-2 text-xs text-muted"
                              title={member.agent.name}
                            >
                              <PetPortrait
                                index={member.avatarIndex}
                                className="size-6 object-contain"
                              />
                              <span className="hidden max-w-24 truncate @md:inline">
                                {member.agent.name}
                              </span>
                            </span>
                          )}
                        </button>
                        {goal && (
                          <button
                            type="button"
                            title={goal}
                            aria-label={t("jobs.filterGoal", { name: goal })}
                            className="mr-3 flex max-w-[30%] shrink-0 items-center gap-1.5 rounded-full bg-accent/10 px-2.5 py-1 text-xs text-accent hover:bg-accent/20"
                            onClick={() => setGoalId(item.goalId ?? null)}
                          >
                            <Target size={13} className="shrink-0" />
                            <span className="truncate">{goal}</span>
                          </button>
                        )}
                        {item.status === "backlog" &&
                          item.agentId &&
                          item.agentId !== officeOwnerId && (
                            <StartTicket ticket={item} />
                          )}
                      </div>
                    );
                  })}
                </div>
              </details>
            );
          })}
        </div>
        {editor === "statuses" && (
          <StatusEditor board={board} onClose={onClose} />
        )}
        {editor && editor !== "statuses" && (
          <TicketEditor
            Review={Review}
            item={editor === "new" ? undefined : editor}
            onCreated={(status) => {
              setDone(status === "done");
              setAgentId("");
              setGoalId(null);
              setSearch("");
            }}
            board={board}
            assignments={assignments}
            locations={locations}
            onChat={onChat}
            onClose={onClose}
          />
        )}
      </div>
    </section>
  );
}

function StartTicket({ ticket }: { ticket: Ticket }) {
  const { t } = useTranslation();
  const { submit, pending, error } = useWorkAction();

  function start() {
    submit({
      type: "ticket",
      current: revisionOf(ticket),
      draft: { ...editableFields(ticket), status: "todo" },
    });
  }

  return (
    <div className="pr-3 @md:pr-4">
      <IconButton
        label={t("jobs.startTicketLabel", { id: String(ticket.id) })}
        disabled={pending}
        onClick={start}
      >
        <Play />
      </IconButton>
      {error && <WorkError />}
    </div>
  );
}
