import { useEffect, useState } from "react";
import { Alert } from "react-native";
import * as SecureStore from "expo-secure-store";
import { OfficeClient } from "@office-bot/client";
import { session, type Session, z } from "@office-bot/shared";
import type { Draft } from "../chats/Composer";
import { t } from "../strings";
import { pinned } from "../lan";
import { watchTickets } from "./notifications";
import type { Tab } from "./OfficeNavigation";

const storeKey = "office.sessions.v1";
const savedOffices = z.array(z.object({ grant: session, name: z.string() }));

export interface SavedOffice {
  grant: Session;
  name: string;
  drafts: Map<string, Draft>;
}

export function officeKey({
  host,
  workspace,
}: Pick<Session, "host" | "workspace">) {
  return host + ":" + workspace;
}

async function restoreOffices(): Promise<SavedOffice[]> {
  const value = await SecureStore.getItemAsync(storeKey);
  const rows = value ? savedOffices.parse(JSON.parse(value)) : [];

  return rows.map((row) => ({ ...row, drafts: new Map<string, Draft>() }));
}

export function useOffices() {
  const [offices, setOffices] = useState<SavedOffice[]>();
  const [page, setPage] = useState<Tab | "offices" | "pairing">("chats");
  const [notification, setNotification] = useState<{
    office: SavedOffice;
    ticket: number;
    id: string;
  }>();
  const active = notification?.office ?? offices?.[0];

  useEffect(() => {
    if (!offices) {
      return;
    }

    return watchTickets((target) => {
      const office = offices.find(
        ({ grant }) => officeKey(grant) === officeKey(target),
      );
      if (office) {
        setNotification({ office, ticket: target.ticket, id: target.id });
        setPage("tickets");
      }
    });
  }, [offices]);

  useEffect(() => {
    void restoreOffices()
      .then(setOffices)
      .catch(() => {
        Alert.alert(t.fail);
        setOffices([]);
      });
  }, []);

  async function update(next: SavedOffice[]) {
    // Store only grants and names. Message drafts stay in memory per office.
    await SecureStore.setItemAsync(
      storeKey,
      JSON.stringify(next.map(({ grant, name }) => ({ grant, name }))),
      { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY },
    );
    setNotification(undefined);
    setOffices(next);
    setPage("chats");
  }

  async function accept(grant: Session) {
    const { office } = await new OfficeClient(grant, pinned).summary();
    const others = offices?.filter(
      (item) => officeKey(item.grant) !== officeKey(grant),
    );

    await update([
      { grant, name: office.name, drafts: new Map() },
      ...(others ?? []),
    ]);
  }

  function choose(item: SavedOffice) {
    const others = offices?.filter((row) => row !== item) ?? [];
    void update([item, ...others]).catch(() => Alert.alert(t.fail));
  }

  async function forget(item: SavedOffice) {
    try {
      await update(offices?.filter((row) => row !== item) ?? []);
    } catch {
      Alert.alert(t.fail);
      return;
    }
    // Forgetting works even when the host is offline.
    await new OfficeClient(item.grant, pinned)
      .call("disconnect")
      .catch(() => {});
  }

  return {
    offices,
    active,
    notification,
    page,
    setPage,
    accept,
    choose,
    forget,
  };
}
