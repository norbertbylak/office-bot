import {
  atDestination,
  guestSpot,
  planTrip,
  tripPose,
  type Trip,
} from "./visits";
import type { RestStop } from "../layout/furnishings";
import type { OfficeSignals, PetFocus, WorkMotion } from "../petInteraction";
import type { Placement, WalkRoute } from "../layout/workshop";
import { petBehavior, petSeed } from "./petBehavior";
import { turnTowards, walkPose } from "./petWalk";

const noticeRadius = 4;
const eyeTravel = 0.18;

function agentPose(
  home: Placement,
  route: WalkRoute,
  seed: number,
  time: number,
  active: boolean,
  routeTime = time,
  seated = false,
) {
  const behavior = petBehavior(seed, time, routeTime);
  const deskYaw = home.yaw + behavior.deskAngle;
  const walkTime = active && !seated ? behavior.walkTime : null;
  const walk =
    walkTime === null
      ? null
      : walkPose(walkTime, deskYaw, route, home.yaw + behavior.returnAngle);
  const progress = walk?.progress ?? 0;
  return {
    x: home.at[0] + route.dx * progress,
    z: home.at[2] + route.dz * progress,
    yaw: walk?.yaw ?? deskYaw,
    pitch: 0,
    lift: 0,
    typing: 0,
    atDesk: walkTime === null,
    moving: walk?.walking ?? false,
    gaitTime: walk?.walking ? walkTime : null,
    blink: active ? behavior.blink : 0,
    breath: active ? behavior.breath : 0,
    idleLook: active ? behavior.look : 0,
  };
}

type AgentPose = ReturnType<typeof agentPose>;

interface Actor {
  home: Placement;
  route: WalkRoute;
  seed: number;
  pose: AgentPose;
  trip: Trip | null;
  lastVisit: string | undefined;
  success: string | undefined;
  jump: number;
  pausedSeconds: number;
  turnProgress: number;
  viewerYaw: number;
  viewerPitch: number;
  neighbours: Actor[];
  attention: number;
  look: number;
  eyes: number;
}

function passingNeighbour(observer: Actor) {
  const { x, z, yaw } = observer.pose;
  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  let nearest = noticeRadius;
  let direction = 0;
  for (const { pose } of observer.neighbours) {
    if (!pose.moving) continue;
    const dx = pose.x - x;
    const dz = pose.z - z;
    const distance = Math.hypot(dx, dz);
    if (distance === 0 || distance >= nearest) continue;
    const forward = (dx * sin + dz * cos) / distance;
    if (forward < -0.5) continue;
    nearest = distance;
    const lateral = (dx * cos - dz * sin) / distance;
    direction = lateral * Math.min(1, noticeRadius - distance);
  }
  return direction;
}

const jumpDuration = 0.74;

function deskGesture(
  pose: AgentPose,
  time: number,
  work: WorkMotion | undefined,
  jump: number,
) {
  if (work === "reading") {
    pose.pitch = 0.16 + Math.sin(time * 3) * 0.035;
    pose.idleLook = Math.sin(time * 3.4);
  } else if (work && work !== "retrying") {
    pose.typing = Math.sin(time * (work === "writing" ? 19 : 11));
    pose.pitch = 0.14 + pose.typing * 0.04;
    pose.lift = 0.032 * Math.abs(pose.typing);
  } else if (jump) {
    pose.lift = 0.25 * Math.abs(Math.sin((jump * 2 * Math.PI) / jumpDuration));
    pose.pitch = -pose.lift * 0.55;
  }
}

function updateDestinations(
  actors: Map<string, Actor>,
  time: number,
  occupied: Set<RestStop["kind"]>,
) {
  for (const { trip } of actors.values()) {
    if (!trip || !atDestination(trip)) continue;
    if (trip.target.kind !== "visit") {
      occupied.add(trip.target.kind);
      continue;
    }
    const host = actors.get(trip.target.host);
    if (!host || host.turnProgress || !host.pose.atDesk) continue;
    const blend = Math.min(
      1,
      (trip.elapsed - trip.arrival) * 3,
      (trip.departure - trip.elapsed) * 3,
    );
    host.pose.yaw = turnTowards(
      host.pose.yaw,
      trip.target.yaw + Math.PI,
      blend,
    );
    host.pose.pitch = 0.1 * Math.sin(time * 7);
    host.pose.typing = 0;
  }
}

function updateFocus(
  actor: Actor,
  focus: PetFocus | undefined,
  active: boolean,
  delta: number,
) {
  const hovered = focus?.id === actor.route.agentId;
  if (hovered) {
    actor.viewerYaw = focus.yaw;
    actor.viewerPitch = focus.pitch;
  }
  // Freeze just the route clock through both turns. Breathing and blinking keep time.
  if (hovered || actor.turnProgress > 0) actor.pausedSeconds += delta;
  const step = active ? delta / 0.45 : 1;
  actor.turnProgress = Math.max(
    0,
    Math.min(1, actor.turnProgress + (hovered ? step : -step)),
  );
  return hovered;
}

function updateGaze(
  actors: Map<string, Actor>,
  active: boolean,
  delta: number,
) {
  const blend = 1 - Math.exp(-delta * 5);
  for (const actor of actors.values()) {
    const target =
      active && actor.pose.atDesk && !actor.turnProgress
        ? passingNeighbour(actor)
        : 0;
    actor.attention = active
      ? actor.attention + (target - actor.attention) * blend
      : 0;
    const idle = actor.pose.idleLook * (1 - Math.abs(actor.attention));
    const ambientWeight = 1 - actor.turnProgress;
    actor.look = (actor.attention + idle * 0.4) * ambientWeight;
    const eyeLead =
      Math.sin(actor.viewerYaw - actor.pose.yaw) * actor.turnProgress;
    const targetEyes =
      ((actor.attention + idle) * ambientWeight + eyeLead) * eyeTravel;
    actor.eyes = active
      ? actor.eyes + (targetEyes - actor.eyes) * (1 - Math.exp(-delta * 13))
      : 0;
  }
}

/** Sample everybody's world position first so different species see the same instant. */
export function createOfficeMotion(batches: ReadonlyMap<string, Placement[]>) {
  const actors = new Map<string, Actor>();
  for (const placements of batches.values()) {
    for (const home of placements) {
      const route = home.walk;
      if (!route) continue;
      const seed = petSeed(route.agentId);
      actors.set(route.agentId, {
        home,
        route,
        seed,
        pose: agentPose(home, route, seed, 0, false),
        trip: null,
        lastVisit: undefined,
        success: undefined,
        jump: 0,
        pausedSeconds: 0,
        turnProgress: 0,
        viewerYaw: 0,
        viewerPitch: 0,
        neighbours: [],
        attention: 0,
        look: 0,
        eyes: 0,
      });
    }
  }
  // Ambient gaze only tracks passing neighbours from nearby desks.
  for (const observer of actors.values()) {
    for (const other of actors.values()) {
      if (observer === other) continue;
      const reach = noticeRadius + Math.hypot(other.route.dx, other.route.dz);
      if (
        Math.hypot(
          other.home.at[0] - observer.home.at[0],
          other.home.at[2] - observer.home.at[2],
        ) <= reach
      ) {
        observer.neighbours.push(other);
      }
    }
  }
  let nextBreak = 8;
  let breakIndex = 0;
  const roster = [...actors.values()];
  const occupied = new Set<RestStop["kind"]>();
  return {
    clock: 0,
    actors,
    restingAt(item: RestStop["kind"]) {
      return occupied.has(item);
    },
    update(
      time: number,
      delta: number,
      active: boolean,
      focus?: PetFocus,
      signals?: OfficeSignals,
      stops: readonly RestStop[] = [],
    ) {
      this.clock = time;
      if (active && time >= nextBreak && stops.length && roster.length) {
        const free = roster.filter(
          (a) =>
            a.pose.atDesk &&
            !a.trip &&
            !signals?.work.has(a.route.agentId) &&
            focus?.id !== a.route.agentId,
        );
        const pet = free.length ? free[breakIndex % free.length] : undefined;
        if (pet) {
          pet.trip = planTrip(pet.home, stops[breakIndex % stops.length]!);
          breakIndex++;
        }
        nextBreak = time + 18;
      }
      for (const actor of actors.values()) {
        const id = actor.route.agentId;
        const work = signals?.work.get(id);
        const visit = signals?.visits.get(id);
        const host = visit && actors.get(visit.host);
        if (visit && host && actor.lastVisit !== visit.key) {
          actor.lastVisit = visit.key;
          if (active)
            actor.trip = planTrip(actor.home, guestSpot(host.home, visit.host));
        }
        // Work interrupts a coffee break, but a social visit always finishes.
        const trip = actor.trip;
        if (
          !active ||
          (trip &&
            trip.target.kind !== "visit" &&
            (work || !stops.some((stop) => stop.kind === trip.target.kind)))
        )
          actor.trip = null;
        const success = signals?.celebrate.get(id);
        if (success && actor.success !== success) {
          actor.success = success;
          actor.jump = active && !work ? jumpDuration : 0;
        }
        actor.jump = active ? Math.max(0, actor.jump - delta) : 0;
        const hovered = updateFocus(actor, focus, active, delta);
        actor.pose = agentPose(
          actor.home,
          actor.route,
          actor.seed,
          time,
          active,
          time - actor.pausedSeconds,
          Boolean(actor.trip || work || actor.jump || stops.length),
        );
        const pose = actor.pose;
        if (actor.trip) {
          if (!actor.turnProgress && !hovered) actor.trip.elapsed += delta;
          if (actor.trip.elapsed >= actor.trip.duration) actor.trip = null;
          else Object.assign(pose, tripPose(actor.trip));
        } else if (active && !actor.turnProgress) {
          deskGesture(pose, time, work, actor.jump);
        }
        if (actor.turnProgress > 0) {
          pose.yaw = turnTowards(pose.yaw, actor.viewerYaw, actor.turnProgress);
          pose.pitch = turnTowards(0, actor.viewerPitch, actor.turnProgress);
          pose.moving = false;
          pose.gaitTime = null;
        }
      }
      occupied.clear();
      updateDestinations(actors, time, occupied);
      updateGaze(actors, active, delta);
    },
  };
}

export type OfficeMotion = ReturnType<typeof createOfficeMotion>;
