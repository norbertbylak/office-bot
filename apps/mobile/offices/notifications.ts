import { Platform } from "react-native";
import * as Notifications from "expo-notifications";
import { z } from "@office-bot/shared";
import { t } from "../strings";

const ticketTarget = z.object({
  host: z.string(),
  workspace: z.string(),
  ticket: z.int().positive(),
});

export type TicketNotification = z.infer<typeof ticketTarget> & { id: string };

export function watchTickets(open: (target: TicketNotification) => void) {
  function handle(response: Notifications.NotificationResponse) {
    const { identifier, content } = response.notification.request;
    const result = ticketTarget.safeParse(content.data);
    Notifications.clearLastNotificationResponse();
    if (result.success) {
      open({ ...result.data, id: identifier });
    }
  }

  const subscription =
    Notifications.addNotificationResponseReceivedListener(handle);
  const initial = Notifications.getLastNotificationResponse();
  if (initial) {
    handle(initial);
  }

  return () => subscription.remove();
}

export async function requestPushToken() {
  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync("tickets", {
      name: t.tickets,
      importance: Notifications.AndroidImportance.HIGH,
    });
  }
  const permission = await Notifications.requestPermissionsAsync();
  if (!permission.granted) {
    throw new Error("Notification permission denied");
  }

  return (await Notifications.getExpoPushTokenAsync()).data;
}
