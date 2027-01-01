import { Alert } from "react-native";
import { t } from "../strings";

export function confirm(
  title: string,
  message: string,
  run: () => void,
  destructive = false,
) {
  Alert.alert(title, message, [
    { text: t.cancel, style: "cancel" },
    {
      text: destructive ? t.remove : t.apply,
      style: destructive ? "destructive" : "default",
      onPress: run,
    },
  ]);
}
