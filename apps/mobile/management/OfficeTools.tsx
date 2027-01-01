import { Option } from "../ui/Sheet";
import { useToolActions } from "./useToolActions";
import type { DesktopAction } from "../../../src/shared/chat/desktop";
import { useCallback, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import type { OfficeClient } from "@office-bot/client";
import {
  RemoteError,
  type OfficeRequest,
  type Summary,
  type SharedListing,
} from "@office-bot/shared";
import { catalog, prices } from "../../../src/shared/office/progress";
import { type Live, useLive } from "../data";
import type { Drafts } from "../drafts";
import { t, explain } from "../strings";
import { Files, Uploads } from "../tickets/Uploads";
import { useSubmission } from "../tickets/useSubmission";
import { Button, Header, Field } from "../ui/Controls";
import { confirm } from "../ui/confirm";
import { shared } from "../ui/theme";
import type { Tools } from "./types";
import { Agents } from "./Agents";
import { Workflows, Statuses } from "./Workflows";

interface Props {
  client: OfficeClient;
  live: Live;
  summary: Summary;
  drafts: Drafts;
  back: () => void;
  proposal?: DesktopAction;
  selected?: { agentId: string; thread: string };
}

function Requests({ state, run, busy }: Tools) {
  return (
    <>
      {!state.requests.length && <Text style={shared.caption}>{t.none}</Text>}
      {state.requests.map((request) => {
        const name = (id: string) =>
          state.office.assignments.find((a) => a.agent.id === id)?.agent.name ??
          id;
        const scope = [
          name(request.agentId) + " → " + name(request.targetId),
          request.project,
          t[request.confirmation ?? request.operation ?? request.level],
          request.question,
        ].join("\n");

        return (
          <View style={shared.panel} key={request.id}>
            <Text selectable style={shared.text}>
              {scope}
            </Text>
            <View style={shared.wrap}>
              {(["deny", "once", "always"] as const).map((decision) => {
                if (
                  (decision === "always" && !request.level) ||
                  (decision === "once" && !request.temporary)
                ) {
                  return null;
                }

                const deleting =
                  decision === "once" &&
                  (request.operation === "deleteTickets" ||
                    request.confirmation === "removeFlow" ||
                    request.confirmation === "removeMemory");
                const label = deleting ? t.remove : t[decision];

                return (
                  <Button
                    key={decision}
                    disabled={busy}
                    title={label}
                    onPress={() =>
                      run(
                        { type: "decide", id: request.id, decision },
                        [
                          label,
                          scope,
                          decision === "always" && t.persistentAccess,
                        ]
                          .filter(Boolean)
                          .join("\n"),
                        deleting,
                      )
                    }
                  />
                );
              })}
            </View>
          </View>
        );
      })}
    </>
  );
}

function Progress({ state: { progress }, run, busy }: Tools) {
  return (
    <>
      <Text style={shared.heading}>★ {progress.balance}</Text>
      {!progress.dismissed && (
        <Button
          title={t.back}
          disabled={busy}
          onPress={() => run({ type: "dismiss" }, t.progress + " · " + t.back)}
        />
      )}
      {catalog.map((item) => {
        const move = progress.placed.includes(item) ? "store" : "place";
        const type = progress.owned.includes(item) ? move : "buy";
        const title =
          t[type] +
          " · " +
          item +
          (type === "buy" ? " · ★ " + prices[item] : "");

        return (
          <Button
            key={item}
            title={title}
            disabled={busy}
            onPress={() => run({ type, item }, title)}
          />
        );
      })}
    </>
  );
}

function Shared({ client, run, busy, live }: Tools) {
  const load = useCallback(
    async () => (await client.call("sharedFiles")) as SharedListing,
    [client],
  );
  const { data, error } = useLive(load, live, "files");
  const [failure, setFailure] = useState("");
  async function upload(files: Parameters<typeof Uploads>[0]["files"]) {
    try {
      setFailure("");
      const skipped = await client.call("upload", [
        { key: "addSharedFiles", args: [], files },
      ]);
      if (skipped) {
        setFailure(t.invalid);
      }
    } catch (error) {
      setFailure(
        error instanceof RemoteError && error.reason === "offline"
          ? t.unknown
          : explain(error),
      );
    } finally {
      live.refresh();
    }
  }

  return (
    <>
      <Button
        title={t.folder}
        disabled={busy}
        onPress={() => run({ type: "showSharedFolder" }, t.folder)}
      />
      <Button
        title={t.hostPicker}
        disabled={busy}
        onPress={() =>
          run({ type: "addSharedFiles" }, t.sharedFiles + " · " + t.hostPicker)
        }
      />
      <Uploads
        disabled={busy}
        onChange={(files) =>
          confirm(
            t.sharedFiles,
            files.map((file) => file.name).join("\n"),
            () => void upload(files),
          )
        }
      />
      {!!(failure || error) && (
        <Text style={shared.error}>{failure || error}</Text>
      )}
      <Files
        client={client}
        files={data?.files.map(({ path }, id) => ({ id, name: path })) ?? []}
      />
    </>
  );
}

interface DesktopProps {
  office: string;
  client: OfficeClient;
  busy: boolean;
  live: Live;
}
function Desktop({ office, client, busy, live }: DesktopProps) {
  const [name, setName] = useState("");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  async function send(command: OfficeRequest) {
    setPending(true);
    setMessage(t.desktopConfirm);
    try {
      await client.officeRequest(command, office);
      setMessage(t.received);
    } catch (error) {
      setMessage(
        error instanceof RemoteError && error.reason === "offline"
          ? t.unknown
          : explain(error),
      );
    } finally {
      setPending(false);
      live.refresh();
    }
  }

  return (
    <>
      <Text style={shared.caption}>{message || t.desktopConfirm}</Text>
      <Field
        value={name}
        onChangeText={setName}
        placeholder={t.name}
        maxLength={48}
      />
      {(["rename", "create", "switch"] as const).map((type) => (
        <Button
          key={type}
          title={t[type]}
          disabled={busy || pending || !name.trim()}
          onPress={() =>
            confirm(
              t[type],
              office + " → " + name + "\n" + t.desktopConfirm,
              () => void send({ type, name }),
            )
          }
        />
      ))}
      <Text style={shared.label}>{t.language}</Text>
      {(["en", "pl"] as const).map((language) => (
        <Button
          title={language === "en" ? "English" : "Polski"}
          key={language}
          disabled={busy || pending}
          onPress={() =>
            confirm(
              t.language,
              office + " · " + language,
              () => void send({ type: "language", language }),
            )
          }
        />
      ))}
      <Button
        title={t.remove + " · " + office}
        disabled={busy || pending}
        onPress={() =>
          confirm(
            office,
            t.removeOffice,
            () => void send({ type: "remove" }),
            true,
          )
        }
      />
    </>
  );
}

const icons = {
  team: "users",
  projects: "folder",
  request: "inbox",
  status: "check-square",
  sharedFiles: "file-text",
  flows: "repeat",
  progress: "star",
  desktop: "monitor",
  settings: "settings",
} as const;
type Page = keyof typeof icons;
const pages = Object.keys(icons) as Page[];

function proposalPage({ action }: DesktopAction): Page {
  switch (action) {
    case "removeAgent":
      return "team";
    case "fullAccess":
    case "automatic":
      return "settings";
    case "addSharedFiles":
      return "sharedFiles";
    case "selectProject":
    case "addProject":
    case "projectAccess":
      return "projects";
    case "chooseFiles":
      return "sharedFiles";
    case "createWorkspace":
    case "renameWorkspace":
    case "switchWorkspace":
    case "removeWorkspace":
    case "language":
      return "desktop";
  }
}

export function OfficeTools({
  client,
  live,
  summary,
  back,
  drafts,
  selected,
  proposal,
}: Props) {
  const load = useCallback(() => client.management(), [client]);
  const { data: state, ready, error } = useLive(load, live, "management");
  const [page, select] = useState<Page | undefined>(() => {
    if (proposal) {
      return proposalPage(proposal);
    }

    return selected ? "projects" : undefined;
  });
  const { notice, busy, submit } = useSubmission(
    client,
    live,
    drafts,
    ready,
    summary.deviceId,
    () => select(undefined),
  );
  const title = page ? t[page] : t.tools;
  const { tools, failure, clearFailure } = useToolActions({
    client,
    live,
    state,
    busy,
    title,
    office: summary.office.name,
  });
  function leave() {
    clearFailure();
    if (page && !selected) {
      select(undefined);
    } else {
      back();
    }
  }

  return (
    <View style={shared.flex}>
      <Header back={leave} title={title} subtitle={summary.office.name} />
      {notice}
      {!!failure && (
        <Text style={shared.caption} onPress={() => clearFailure()}>
          {failure}
        </Text>
      )}
      <ScrollView
        key={page ?? "tools"}
        contentContainerStyle={shared.body}
        keyboardShouldPersistTaps="handled"
      >
        {!page && (
          <Text style={shared.caption}>
            {summary.management ? t.manageHint : t.management}
          </Text>
        )}
        {proposal && (
          <Text selectable style={shared.text}>
            {[
              proposal.action,
              proposal.target,
              proposal.project,
              proposal.value,
            ]
              .filter(Boolean)
              .join(" · ")}
          </Text>
        )}
        {!!error && error !== t.management && (
          <Text style={shared.error} onPress={() => live.refresh()}>
            {error} · {t.retry}
          </Text>
        )}
        {!page &&
          summary.management &&
          pages.map((key) => (
            <Option
              icon={icons[key]}
              title={
                t[key] + (key === "request" ? " · " + summary.waiting : "")
              }
              key={key}
              onPress={() => select(key)}
            />
          ))}
        {tools && summary.management && (
          <>
            {page === "desktop" && (
              <Desktop
                client={client}
                live={live}
                busy={tools.busy}
                office={summary.office.name}
              />
            )}
            {page === "request" && <Requests {...tools} />}
            {(page === "team" ||
              page === "projects" ||
              page === "settings") && (
              <Agents
                {...tools}
                page={page}
                selected={proposal ? undefined : selected}
              />
            )}
            {page === "progress" && <Progress {...tools} />}
            {page === "sharedFiles" && <Shared {...tools} />}
            {page === "flows" && <Workflows {...tools} submit={submit} />}
            {page === "status" && <Statuses {...tools} submit={submit} />}
          </>
        )}
      </ScrollView>
    </View>
  );
}
