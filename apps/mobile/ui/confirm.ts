import { Alert } from "react-native";
import { t } from "../strings";

export function confirm(
  title: string,
  message: string,
  run: () => void,
  destructive = false,
  label?: string,
) {
  Alert.alert(title, message, [
    { text: t.cancel, style: "cancel" },
    {
      text: label ?? (destructive ? t.remove : t.apply),
      style: destructive ? "destructive" : "default",
      onPress: run,
    },
  ]);
}
