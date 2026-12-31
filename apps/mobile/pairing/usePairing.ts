import { useEffect, useRef, useState } from "react";
import { Platform } from "react-native";
import { useCameraPermissions } from "expo-camera";
import { beginPairing, readInvitation } from "@office-bot/client";
import type { Session } from "@office-bot/shared";
import { explain, t } from "../strings";

type Step =
  | { kind: "welcome" | "scan" | "paste" | "connecting" }
  | { kind: "verify"; code: string; name: string; host: string };

export function usePairing(onAccept: (session: Session) => Promise<void>) {
  const [permission, ask] = useCameraPermissions();
  const [step, setStep] = useState<Step>({ kind: "welcome" });
  const [error, setError] = useState("");
  // A camera may deliver multiple frames before React hides the scanner.
  const current = useRef<symbol | null>(null);

  useEffect(
    () => () => {
      current.current = null;
    },
    [],
  );

  function show(kind: "welcome" | "scan" | "paste") {
    current.current = null;
    setStep({ kind });
    setError("");
  }

  async function connect(data: string) {
    if (current.current) {
      return;
    }
    const attempt = Symbol();
    current.current = attempt;
    setStep({ kind: "connecting" });
    setError("");
    try {
      const invite = readInvitation(data.trim(), "mobile");
      const pending = await beginPairing(
        invite,
        Platform.OS === "ios" ? "iPhone" : "Android",
      );
      if (current.current !== attempt) {
        return;
      }
      setStep({
        kind: "verify",
        code: pending.code,
        name: invite.name,
        host: invite.endpoint,
      });
      while (current.current === attempt) {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        if (current.current !== attempt) {
          return;
        }
        const grant = await pending.poll();
        if (grant && current.current === attempt) {
          await onAccept(grant);
          return;
        }
      }
    } catch (error) {
      if (current.current === attempt) {
        show(step.kind === "paste" ? "paste" : "welcome");
        setError(explain(error));
      }
    }
  }

  async function scan() {
    setError("");
    try {
      if (permission?.granted || (await ask()).granted) {
        show("scan");
        return;
      }
    } catch {
      // The manual invitation is available even when camera access fails.
    }
    setError(t.allow);
  }

  return { step, error, show, scan, connect, clearError: () => setError("") };
}
