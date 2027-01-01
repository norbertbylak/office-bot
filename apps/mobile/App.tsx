import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  StatusBar,
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { MotionProvider } from "./ui/Motion";
import { Office } from "./offices/Office";
import { officeKey, useOffices } from "./offices/useOffices";
import { Pair } from "./pairing/Pair";
import { colors, shared } from "./ui/theme";

function Workspace() {
  const {
    offices,
    active,
    page,
    notification,
    accept,
    choose,
    forget,
    setPage,
  } = useOffices();

  if (!offices) {
    return <ActivityIndicator color={colors.mint} />;
  }
  if (!active || page === "pairing") {
    return (
      <Pair
        onAccept={accept}
        back={active ? () => setPage("chats") : undefined}
      />
    );
  }

  return (
    <Office
      key={officeKey(active.grant)}
      active={active}
      offices={offices}
      notification={notification}
      onChoose={choose}
      page={page}
      onNavigate={setPage}
      onForget={(item) => void forget(item)}
    />
  );
}

export function App() {
  return (
    <SafeAreaProvider>
      <SafeAreaView style={shared.screen}>
        <StatusBar barStyle="light-content" />
        <KeyboardAvoidingView
          style={shared.flex}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
        >
          <MotionProvider>
            <Workspace />
          </MotionProvider>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
