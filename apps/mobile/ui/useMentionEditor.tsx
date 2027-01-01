import { useState } from "react";
import type { TextInputProps } from "react-native";
import type { Summary } from "@office-bot/shared";
import {
  editMentions,
  endOf,
  type Mention,
} from "../../../src/shared/office/mentions";
import { Button } from "./Controls";

interface MentionEditor {
  text: string;
  mentions?: Mention[] | undefined;
  agents: Summary["agents"];
  limit: number;
  update: (text: string, mentions: Mention[]) => void;
}

export function useMentionEditor({
  text,
  mentions = [],
  agents,
  limit,
  update,
}: MentionEditor) {
  const [selection, setSelection] = useState({ start: 0, end: 0 });
  const [cursor, setCursor] = useState<number>();
  const token =
    selection.start === selection.end
      ? text
          .slice(0, selection.start)
          .match(/(?:^|[^\p{L}\p{N}_@])@([\p{L}\p{M}\d_-]*)$/u)?.[1]
      : undefined;
  const options =
    token === undefined
      ? []
      : agents.filter(
          (agent) =>
            text.length - token.length + agent.name.length <= limit &&
            agent.name.toLowerCase().includes(token.toLowerCase()),
        );
  function change(value: string) {
    // Use the pre-edit range to distinguish a paste over a selected name
    // from an edit after it. Never infer identity from the resulting text.
    const caret = Math.max(0, selection.end + value.length - text.length);
    const intact = mentions.filter(
      (item) => selection.start >= endOf(item) || selection.end <= item.start,
    );
    update(
      value,
      editMentions(text, value, caret, intact).filter((item) =>
        value.startsWith("@" + item.name, item.start),
      ),
    );
    setCursor(undefined);
  }

  function pick(agent: Summary["agents"][number]) {
    if (token === undefined) {
      return;
    }
    const start = selection.start - token.length - 1;
    const suffix = text.slice(selection.end);
    const space =
      !/^\s/.test(suffix) &&
      text.length - token.length + agent.name.length < limit;
    const prefix = text.slice(0, start) + "@" + agent.name + (space ? " " : "");
    const next = prefix + suffix;
    const updated = editMentions(text, next, prefix.length, mentions).filter(
      (item) => item.start !== start,
    );
    updated.push({ start, name: agent.name, agentId: agent.id });
    update(
      next,
      updated.sort((a, b) => a.start - b.start),
    );
    setSelection({ start: prefix.length, end: prefix.length });
    setCursor(prefix.length);
  }

  const input: TextInputProps = {
    value: text,
    onChangeText: change,
    maxLength: limit,
    selection:
      cursor === undefined ? undefined : { start: cursor, end: cursor },
    onSelectionChange: ({ nativeEvent }) => {
      setSelection(nativeEvent.selection);
      setCursor(undefined);
    },
  };

  return {
    input,
    suggestions: options.map((agent) => (
      <Button
        key={agent.id}
        title={
          "@" + agent.name + (agent.jobTitle ? " · " + agent.jobTitle : "")
        }
        onPress={() => pick(agent)}
      />
    )),
  };
}
