import type { Ticket } from "../work/tickets";

export const firstDay = ["chat", "delegate", "result"] as const;

export type FirstStep = (typeof firstDay)[number];

export const challenges = ["memory", "teamwork", "automation"] as const;

export type Goal = FirstStep | (typeof challenges)[number];

export const rewards: Record<Goal, number> = {
  chat: 20,
  delegate: 25,
  result: 35,
  memory: 20,
  teamwork: 35,
  automation: 45,
};

export const prices = {
  plant: 20,
  rug: 25,
  lamp: 25,
  coffee: 35,
  sofa: 40,
  aquarium: 50,
};

export type Decoration = keyof typeof prices;

export const catalog = Object.keys(prices) as Decoration[];

export const minutesPerStar = 10;

export const dailyLimit = 8;

export interface Progress {
  balance: number;
  completed: Goal[];
  owned: Decoration[];
  placed: Decoration[];
  dismissed: boolean;
  todayMinutes: number;
}

export type ProgressCommand =
  | { type: "dismiss" }
  | { type: "viewResult"; ticketId: number }
  | { type: "buy" | "place" | "store"; item: Decoration };

export function hasResult(ticket: Ticket) {
  return (
    !ticket.approval &&
    ticket.chat !== null &&
    ["review", "merge", "done"].includes(ticket.status)
  );
}
