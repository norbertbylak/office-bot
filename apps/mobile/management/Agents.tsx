import { useCallback, useState } from "react";
import { Text, View } from "react-native";
import { randomUUID } from "expo-crypto";
import { avatarModels } from "../../../src/shared/office/avatars";
import type { Assignment } from "../../../src/shared/office/team";
import {
  levels,
  computerSpace,
  privateSpace,
  projectAccess,
} from "../../../src/shared/workspace/locations";
import {
  providerIds,
  type ProviderInfo,
} from "../../../src/shared/chat/providers";
import { useLive } from "../data";
import { t } from "../strings";
import { Choice } from "../tickets/TicketFields";
import { Button, Field } from "../ui/Controls";
import { shared } from "../ui/theme";
import type { Tools } from "./types";

type Member = Tools & { member: Assignment };
function Profile({
  member,
  run,
  busy,
  state,
}: Tools & { member?: Assignment }) {
  const [revision] = useState(state.revision);
  const [profile, set] = useState({
    name: member?.agent.name ?? "",
    jobTitle: member?.agent.jobTitle ?? "",
    instructions: member?.agent.instructions ?? "",
    avatarIndex: member?.avatarIndex ?? 0,
  });

  return (
    <>
      <Field
        placeholder={t.name}
        editable={member?.agent.id !== "mira"}
        value={profile.name}
        onChangeText={(name) => set({ ...profile, name })}
      />
      <Field
        placeholder={t.role}
        value={profile.jobTitle}
        onChangeText={(jobTitle) => set({ ...profile, jobTitle })}
      />
      <Field
        placeholder={t.instructions}
        multiline
        value={profile.instructions}
        onChangeText={(instructions) => set({ ...profile, instructions })}
      />
      <View style={shared.wrap}>
        {avatarModels.map((title, index) => (
          <Choice
            key={title}
            title={title}
            selected={profile.avatarIndex === index}
            onPress={() => set({ ...profile, avatarIndex: index })}
          />
        ))}
      </View>
      <Button
        primary
        title={t.save}
        disabled={busy || !profile.name.trim()}
        onPress={() =>
          run(
            member
              ? { type: "editAgent", agentId: member.agent.id, profile }
              : { type: "hire", id: randomUUID(), profile },
            (member ? t.edit : t.add) + " · " + profile.name,
            false,
            revision,
          )
        }
      />
      {member && member.agent.id !== "mira" && (
        <Button
          title={t.remove}
          disabled={busy}
          onPress={() =>
            run(
              { type: "removeAgent", agentId: member.agent.id },
              member.agent.name + "\n" + t.removeAgent,
              true,
            )
          }
        />
      )}
    </>
  );
}

function Provider({ member, run, busy, client, live }: Member) {
  const { id: agentId, name, provider = "codex", model } = member.agent;
  const load = useCallback(
    async () => (await client.call("providerInfo", [provider])) as ProviderInfo,
    [client, provider],
  );
  const { data, error } = useLive(load, live, "team");
  const [selected, select] = useState(model?.id);
  const current = data?.models.find((item) => item.id === selected);
  const [fast, setFast] = useState(model?.fast ?? false);

  return (
    <>
      <Text style={shared.label}>{t.model}</Text>
      <View style={shared.wrap}>
        {providerIds.map((id) => (
          <Choice
            key={id}
            title={id}
            selected={provider === id}
            onPress={() =>
              run(
                { type: "selectProvider", agentId, provider: id },
                name + " → " + id,
              )
            }
          />
        ))}
      </View>
      {!!error && <Text style={shared.error}>{error}</Text>}
      <View style={shared.wrap}>
        {data?.models.map((item) => (
          <Choice
            key={item.id}
            title={item.label}
            selected={selected === item.id}
            onPress={() => select(item.id)}
          />
        ))}
      </View>
      {current?.supportsFast && (
        <Choice title="Fast" selected={fast} onPress={() => setFast(!fast)} />
      )}
      {current && (
        <View style={shared.wrap}>
          {(current.efforts.length
            ? current.efforts
            : [current.defaultEffort]
          ).map((effort) => (
            <Button
              key={effort}
              disabled={busy}
              title={effort || t.save}
              onPress={() =>
                run(
                  {
                    type: "selectModel",
                    agentId,
                    provider,
                    model: {
                      id: current.id,
                      effort,
                      fast: current.supportsFast && fast,
                    },
                  },
                  [name, provider, current.label, effort].join(" · "),
                )
              }
            />
          ))}
        </View>
      )}
    </>
  );
}

function Settings({ state, run, member }: Tools & { member?: Assignment }) {
  const { execution } = state.locations;
  const agentId = member?.agent.id;
  const values = agentId ? execution.overrides[agentId] : execution.defaults;

  return (
    <>
      {(["fullAccess", "automatic"] as const).map((capability) => (
        <View key={capability} style={shared.panel}>
          <Text style={shared.name}>{t[capability]}</Text>
          <View style={shared.wrap}>
            {(agentId ? [true, false, null] : [true, false]).map((enabled) => {
              const title =
                enabled === null ? t.inherit : t[enabled ? "on" : "off"];

              return (
                <Choice
                  key={title}
                  title={title}
                  selected={(values?.[capability] ?? null) === enabled}
                  onPress={() =>
                    run(
                      {
                        type: "access",
                        change: {
                          kind: "execution",
                          agentId,
                          capability,
                          enabled,
                        },
                      },
                      [member?.agent.name ?? t.team, t[capability], title].join(
                        " · ",
                      ),
                    )
                  }
                />
              );
            })}
          </View>
        </View>
      ))}
    </>
  );
}

interface FactProps {
  text: string;
  update: (value: string | null) => void;
  busy: boolean;
}
function Fact({ text, update, busy }: FactProps) {
  const [value, set] = useState(text);

  return (
    <View style={shared.card}>
      <Field
        placeholder={t.memory}
        multiline
        value={value}
        onChangeText={set}
      />
      <View style={shared.wrap}>
        <Button
          title={t.save}
          disabled={busy || !value.trim() || text === value}
          onPress={() => update(value)}
        />
        <Button title={t.remove} disabled={busy} onPress={() => update(null)} />
      </View>
    </View>
  );
}

function Projects({
  client,
  live,
  state,
  member,
  thread,
  run,
  busy,
}: Member & { thread?: string }) {
  const { id: agentId, name } = member.agent;
  const load = useCallback(
    () => client.context(agentId, thread),
    [agentId, thread, client],
  );
  const { data, error, ready } = useLive(load, live, "management");
  const { locations } = state;
  const [level, setLevel] = useState<(typeof levels)[number]>("read");
  if (!data) {
    return <Text style={shared.error}>{error}</Text>;
  }
  const address = { agentId, thread, project: data.project };

  return (
    <>
      {!!error && <Text style={shared.error}>{error}</Text>}
      <Text style={shared.label}>{t.destination}</Text>
      {[
        privateSpace(agentId),
        computerSpace(agentId),
        ...locations.projects,
      ].map((destination) => {
        const label =
          destination === computerSpace(agentId) ? t.computer : destination;
        const title = destination === privateSpace(agentId) ? t.private : label;

        return (
          <Choice
            key={destination}
            title={
              title +
              " · " +
              projectAccess(locations, { agentId, project: destination })
            }
            selected={data.project === destination}
            onPress={() => {
              if (ready) {
                run(
                  { type: "selectLocation", ...address, destination },
                  name + " → " + title,
                );
              }
            }}
          />
        );
      })}
      <Text style={shared.label}>
        {t.add + " · " + t.projects + " · " + t.team}
      </Text>
      <View style={shared.wrap}>
        {levels.map((item) => (
          <Choice
            key={item}
            title={item === "none" ? t.noneAccess : t[item]}
            selected={level === item}
            onPress={() => setLevel(item)}
          />
        ))}
      </View>
      {[...state.projects, null].map((root) => (
        <Button
          key={root ?? "picker"}
          title={root ?? t.hostPicker}
          disabled={busy || !ready}
          onPress={() =>
            run(
              { type: "project", ...address, root, level },
              [root ?? t.hostPicker, t.team, level].join(" · "),
            )
          }
        />
      ))}
      {locations.projects.map((project) => (
        <View style={shared.panel} key={project}>
          <Text style={shared.name}>{project}</Text>
          {[true, false].map((team) => {
            const policy = locations.policies[project];
            const value = team ? policy?.team : policy?.overrides[agentId];
            const label = team ? t.team : name;

            return (
              <View key={label} style={shared.wrap}>
                <Text style={shared.text}>{label}</Text>
                {[...levels, ...(team ? [] : [null])].map((level) => {
                  const title =
                    level === null
                      ? t.inherit
                      : t[level === "none" ? "noneAccess" : level];

                  return (
                    <Choice
                      key={title}
                      title={title}
                      selected={(value ?? null) === level}
                      onPress={() =>
                        run(
                          {
                            type: "access",
                            change:
                              team && level
                                ? { kind: "team", project, level }
                                : { kind: "agent", agentId, project, level },
                          },
                          [project, label, title].join("\n"),
                        )
                      }
                    />
                  );
                })}
              </View>
            );
          })}
        </View>
      ))}
      <Text style={shared.label}>{t.memory}</Text>
      {data.memories.map((fact) => (
        <Fact
          key={fact.id + fact.text}
          text={fact.text}
          busy={busy || !ready}
          update={(text) =>
            run(
              {
                type: "memory",
                ...address,
                id: fact.id,
                previous: fact.text,
                text,
              },
              [name, data.project, fact.text, text].join("\n"),
              text === null,
            )
          }
        />
      ))}
    </>
  );
}

type AgentProps = Tools & {
  page: "team" | "settings" | "projects";
  selected?: { agentId: string; thread: string };
};

export function Agents({ page, selected, ...tools }: AgentProps) {
  const { assignments } = tools.state.office;
  const [id, select] = useState(selected?.agentId ?? assignments[0]?.agent.id);
  const member = assignments.find((a) => a.agent.id === id);

  return (
    <>
      {!selected && (
        <View style={shared.wrap}>
          {assignments.map(({ agent }) => (
            <Choice
              title={agent.name}
              selected={id === agent.id}
              key={agent.id}
              onPress={() => select(agent.id)}
            />
          ))}
          {page !== "projects" && (
            <Choice
              title={page === "team" ? t.add : t.team}
              selected={!id}
              onPress={() => select(undefined)}
            />
          )}
        </View>
      )}
      {page === "team" && <Profile key={id} member={member} {...tools} />}
      {page === "settings" && <Settings member={member} {...tools} />}
      {member && page === "settings" && (
        <Provider
          member={member}
          key={member.agent.id + member.agent.provider}
          {...tools}
        />
      )}
      {member && page === "projects" && (
        <Projects
          member={member}
          thread={selected?.thread}
          key={id}
          {...tools}
        />
      )}
    </>
  );
}
