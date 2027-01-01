import {
  createContext,
  useContext,
  memo,
  useState,
  type ReactNode,
} from "react";
import {
  Alert,
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { setStringAsync } from "expo-clipboard";
import type { List, ListItem, Nodes, Table } from "mdast";
import { t } from "../strings";
import { Button } from "./Controls";
import { parseMarkdown, webLink } from "./parseMarkdown";
import { colors, shared } from "./theme";

function openLink(url: string) {
  Alert.alert(t.openLink, url, [
    { text: t.cancel, style: "cancel" },
    {
      text: t.openLink,
      onPress: () => void Linking.openURL(url).catch(() => Alert.alert(t.fail)),
    },
  ]);
}

function CodeBlock({ value }: { value: string }) {
  const [copied, setCopied] = useState<string>();
  async function copy() {
    try {
      if (await setStringAsync(value)) {
        setCopied(value);
      } else {
        Alert.alert(t.fail);
      }
    } catch {
      Alert.alert(t.fail);
    }
  }

  return (
    <View style={styles.code}>
      <Button
        icon={copied === value ? "check" : "copy"}
        title={copied === value ? t.copied : t.copy}
        onPress={() => void copy()}
      />
      <ScrollView horizontal>
        <Text selectable style={[shared.text, styles.mono]}>
          {value}
        </Text>
      </ScrollView>
    </View>
  );
}

function DataTable({ table }: { table: Table }) {
  return (
    <ScrollView horizontal keyboardShouldPersistTaps="handled">
      <View style={styles.grid}>
        {table.children.map((row, i) => (
          <View
            key={row.position?.start.offset}
            style={[styles.row, i === 0 && styles.heading]}
          >
            {row.children.map((cell, j) => (
              <View key={cell.position?.start.offset} style={styles.cell}>
                <Text
                  selectable
                  style={[
                    i === 0 ? shared.name : shared.text,
                    { textAlign: table.align?.[j] ?? "left" },
                  ]}
                >
                  {cell.children.map(inline)}
                </Text>
              </View>
            ))}
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

const TicketLinks = createContext<((id: number) => void) | undefined>(
  undefined,
);
interface MessageProps {
  text: string;
  onTicket: (id: number) => void;
}

export function Message({ text, onTicket }: MessageProps) {
  return (
    <TicketLinks.Provider value={onTicket}>
      <Text selectable style={shared.text}>
        <TicketText text={text} />
      </Text>
    </TicketLinks.Provider>
  );
}

function TicketText({ text }: { text: string }) {
  const onTicket = useContext(TicketLinks);
  if (!onTicket) {
    return text;
  }
  const parts = [];
  let start = 0;
  for (const match of text.matchAll(/\bTASK-\d+\b/gi)) {
    const id = Number(match[0].slice(5));
    if (!Number.isSafeInteger(id) || id < 1) {
      continue;
    }
    parts.push(text.slice(start, match.index));
    parts.push(
      <Text
        key={match.index}
        accessibilityRole="link"
        style={styles.link}
        onPress={() => onTicket(id)}
      >
        {match[0]}
      </Text>,
    );
    start = match.index + match[0].length;
  }
  parts.push(text.slice(start));

  return <>{parts}</>;
}

function inline(node: Nodes, key: number): ReactNode {
  const children = "children" in node ? node.children.map(inline) : null;
  switch (node.type) {
    case "link": {
      const url = webLink(node.url);

      return url ? (
        <Text
          key={key}
          accessibilityRole="link"
          style={styles.link}
          onPress={() => openLink(url)}
        >
          <TicketLinks.Provider value={undefined}>
            {children}
          </TicketLinks.Provider>
        </Text>
      ) : (
        children
      );
    }
    case "strong":
      return (
        <Text key={key} style={styles.bold}>
          {children}
        </Text>
      );
    case "emphasis":
      return (
        <Text key={key} style={styles.italic}>
          {children}
        </Text>
      );
    case "delete":
      return (
        <Text key={key} style={styles.deleted}>
          {children}
        </Text>
      );
    case "inlineCode":
      return (
        <Text key={key} style={styles.mono}>
          {node.value}
        </Text>
      );
    case "break":
      return "\n";
    case "image":
    case "imageReference":
      return node.alt || "";
    case "footnoteReference":
      return "[" + node.label + "]";
    case "text":
      return <TicketText key={key} text={node.value} />;
    case "html":
    case "code":
    case "yaml":
      return node.value;
    case "definition":
      return node.label;
    case "thematicBreak":
      return " ";
    case "blockquote":
    case "footnoteDefinition":
    case "heading":
    case "linkReference":
    case "list":
    case "listItem":
    case "paragraph":
    case "root":
    case "table":
    case "tableCell":
    case "tableRow":
      return children;
  }
}

function marker(list: List, item: ListItem, index: number) {
  if (item.checked != null) {
    return item.checked ? "☑" : "☐";
  }

  return list.ordered ? (list.start ?? 1) + index + "." : "•";
}

function block(node: Nodes, key: number): ReactNode {
  switch (node.type) {
    case "heading":
      return (
        <Text
          key={key}
          selectable
          accessibilityRole="header"
          style={[shared.heading, node.depth === 1 && styles.title]}
        >
          {node.children.map(inline)}
        </Text>
      );
    case "blockquote":
    case "footnoteDefinition":
      return (
        <View key={key} style={styles.quote}>
          {node.children.map(block)}
        </View>
      );
    case "list":
      return (
        <View key={key} style={styles.list}>
          {node.children.map((item, index) => (
            <View key={item.position?.start.offset} style={styles.row}>
              <Text style={styles.bullet}>{marker(node, item, index)}</Text>
              <View style={[styles.list, shared.flex]}>
                {item.children.map(block)}
              </View>
            </View>
          ))}
        </View>
      );
    case "thematicBreak":
      return <View key={key} style={styles.rule} />;
    case "code":
      return <CodeBlock key={key} value={node.value} />;
    case "table":
      return <DataTable key={key} table={node} />;
    case "definition":
      return (
        <Text key={key} selectable style={shared.caption}>
          {node.label} · {node.url}
        </Text>
      );
    case "break":
    case "delete":
    case "emphasis":
    case "footnoteReference":
    case "image":
    case "imageReference":
    case "inlineCode":
    case "link":
    case "linkReference":
    case "listItem":
    case "root":
    case "strong":
    case "tableCell":
    case "tableRow":
    case "text":
    case "paragraph":
    case "html":
    case "yaml":
      return (
        <Text key={key} selectable style={shared.text}>
          {inline(node, key)}
        </Text>
      );
  }
}

export const MarkdownPreview = memo(function MarkdownPreview({
  text,
}: {
  text: string;
}) {
  return (
    <Text numberOfLines={1} style={shared.caption}>
      {parseMarkdown(text.slice(0, 400)).map((node, index) => (
        <Text key={node.position?.start.offset}>
          {index > 0 && " "}
          {inline(node, index)}
        </Text>
      ))}
    </Text>
  );
});

interface MarkdownProps {
  text: string;
  onTicket?: (id: number) => void;
}

export const Markdown = memo(function Markdown({
  text,
  onTicket,
}: MarkdownProps) {
  return (
    <TicketLinks.Provider value={onTicket}>
      <View style={styles.content}>{parseMarkdown(text).map(block)}</View>
    </TicketLinks.Provider>
  );
});

const styles = StyleSheet.create({
  content: { gap: 12 },
  row: { flexDirection: "row" },
  list: { gap: 6 },
  bullet: { ...shared.text, color: colors.peach, marginRight: 8 },
  bold: { fontWeight: "700" },
  italic: { fontStyle: "italic" },
  deleted: { textDecorationLine: "line-through" },
  link: { color: colors.peach, textDecorationLine: "underline" },
  mono: {
    fontFamily: Platform.OS === "ios" ? "Menlo" : "monospace",
    color: colors.mint,
    fontSize: 15,
  },
  code: {
    gap: 8,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 12,
    padding: 10,
  },
  quote: {
    borderLeftWidth: 3,
    borderColor: colors.peach,
    paddingLeft: 12,
    gap: 8,
  },
  title: { fontSize: 23 },
  rule: { borderBottomWidth: 1, borderColor: colors.line },
  grid: { borderLeftWidth: 1, borderTopWidth: 1, borderColor: colors.line },
  cell: {
    width: 136,
    padding: 10,
    borderRightWidth: 1,
    borderBottomWidth: 1,
    borderColor: colors.line,
  },
  heading: { backgroundColor: colors.panel },
});
