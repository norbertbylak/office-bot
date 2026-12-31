import Feather from "@expo/vector-icons/Feather";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { t } from "../strings";
import { Avatar } from "../ui/Avatar";
import { Button } from "../ui/Controls";
import { colors, shared } from "../ui/theme";

function TeamIllustration() {
  return (
    <View accessible={false} style={styles.team}>
      <Text style={styles.leftStar}>✦</Text>
      <Text style={styles.rightStar}>✦</Text>
      <View style={styles.leftPortrait}>
        <Avatar name="" index={1} size={78} />
      </View>
      <View style={styles.frontPortrait}>
        <Avatar name="" index={0} size={96} />
      </View>
      <View style={styles.rightPortrait}>
        <Avatar name="" index={4} size={78} />
      </View>
    </View>
  );
}

interface WelcomeProps {
  connecting: boolean;
  onScan: () => void;
  onPaste: () => void;
}

export function Welcome({ connecting, onScan, onPaste }: WelcomeProps) {
  return (
    <>
      <TeamIllustration />
      <Text style={[shared.title, shared.centeredText]}>{t.pair}</Text>
      <Text style={styles.intro}>{t.intro}</Text>
      {connecting ? (
        <ActivityIndicator color={colors.peach} />
      ) : (
        <View style={styles.actions}>
          <Button primary icon="maximize" title={t.scan} onPress={onScan} />
          <Pressable
            accessibilityRole="button"
            onPress={onPaste}
            style={({ pressed }) => [styles.paste, pressed && shared.pressed]}
          >
            <Feather name="clipboard" color={colors.muted} size={16} />
            <Text style={shared.caption}>{t.paste}</Text>
          </Pressable>
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  team: { ...shared.center, flexDirection: "row", height: 128 },
  leftStar: {
    position: "absolute",
    top: 4,
    left: 22,
    color: colors.peach,
    fontSize: 23,
  },
  rightStar: {
    position: "absolute",
    top: 0,
    right: 30,
    color: colors.lilac,
    fontSize: 15,
  },
  leftPortrait: { transform: [{ rotate: "-13deg" }] },
  rightPortrait: { transform: [{ rotate: "13deg" }] },
  frontPortrait: {
    marginHorizontal: -10,
    marginBottom: 26,
    zIndex: 1,
    borderWidth: 5,
    borderColor: colors.bg,
    borderRadius: 36,
  },
  intro: { ...shared.text, ...shared.centeredText, color: colors.muted },
  actions: { gap: 6, marginTop: 10 },
  paste: { ...shared.center, ...shared.row, minHeight: 48 },
});
