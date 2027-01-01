import { StyleSheet } from "react-native";

export const colors = {
  bg: "#111215",
  panel: "#1e2025",
  line: "#32343a",
  ink: "#f4f1ea",
  muted: "#adb1ba",
  mint: "#9aeacb",
  peach: "#f5c99d",
  coral: "#ff9898",
  lilac: "#c2b1ff",
};

export const avatarSize = { author: 32, header: 40, profile: 48, team: 60 };
export const target = 48;

export const shared = StyleSheet.create({
  flex: { flex: 1 },
  shrink: { flexShrink: 1 },
  stack: { gap: 10 },
  accent: { color: colors.peach, fontSize: 15, fontWeight: "600" },
  screen: { flex: 1, backgroundColor: colors.bg },
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  body: { padding: 20, gap: 16 },
  centeredText: { textAlign: "center" },
  title: {
    color: colors.ink,
    fontSize: 31,
    letterSpacing: -1,
    fontWeight: "700",
  },
  heading: {
    color: colors.ink,
    fontSize: 19,
    letterSpacing: -0.35,
    fontWeight: "600",
  },
  text: { fontSize: 16, lineHeight: 23, color: colors.ink },
  name: { color: colors.ink, fontSize: 16, lineHeight: 22, fontWeight: "600" },
  caption: { color: colors.muted, fontSize: 14, lineHeight: 20 },
  label: {
    fontSize: 15,
    letterSpacing: -0.2,
    fontWeight: "600",
    color: colors.muted,
    marginTop: 8,
  },
  error: { color: colors.coral, paddingHorizontal: 18, paddingVertical: 8 },
  panel: {
    padding: 16,
    borderRadius: 20,
    gap: 10,
    backgroundColor: colors.panel,
  },
  card: {
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
    gap: 6,
  },
  head: {
    minHeight: 50,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  center: { alignItems: "center", justifyContent: "center" },
  pressed: { opacity: 0.65 },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
});
