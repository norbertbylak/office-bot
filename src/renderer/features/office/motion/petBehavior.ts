import { walkDuration } from "./petWalk";

/** Key the independent clocks to the agent so editing a team never reshuffles its neighbours. */
export function petSeed(agentId: string) {
  let hash = 2166136261;
  for (const char of agentId) {
    hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  }
  return hash >>> 0;
}

function noise(seed: number, event: number) {
  let value = seed ^ Math.imul(event + 1, 0x9e3779b1);
  value = Math.imul(value ^ (value >>> 16), 0x21f0aaad);
  value = Math.imul(value ^ (value >>> 15), 0x735a2d97);
  return ((value ^ (value >>> 15)) >>> 0) / 4294967296;
}

function eventWindow(
  seed: number,
  time: number,
  period: number,
  duration: number,
) {
  const offsetTime = time + noise(seed, -2) * period;
  const cycle = Math.floor(offsetTime / period);
  const start = noise(seed, cycle) * (period - duration);
  return { elapsed: (offsetTime % period) - start, cycle };
}

function pulse(elapsed: number, duration: number) {
  if (elapsed < 0 || elapsed > duration) return 0;
  return Math.sin((Math.PI * elapsed) / duration) ** 2;
}

export function petBehavior(seed: number, time: number, routeTime = time) {
  const blink = eventWindow(seed, time, 4.7, 0.26);
  const glance = eventWindow(seed ^ 125, time, 6.4, 2.5);
  const walk = eventWindow(
    seed ^ 952,
    routeTime,
    31 + 34 * noise(seed, -3),
    walkDuration,
  );
  const look =
    pulse(glance.elapsed, 2.5) * (noise(seed, glance.cycle) < 0.5 ? -1 : 1);
  const phase = noise(seed, -4) * Math.PI * 2;
  const breath = Math.sin(time * (1.7 + noise(seed, -5)) + phase);
  // The return turn ends at the angle the pet will keep until its next break.
  const deskAngle = (cycle: number) => (noise(seed ^ 317, cycle) - 0.5) * 0.46;
  return {
    deskAngle: deskAngle(
      walk.elapsed < walkDuration ? walk.cycle - 1 : walk.cycle,
    ),
    returnAngle: deskAngle(walk.cycle),
    blink: pulse(blink.elapsed, 0.26),
    look,
    breath,
    walkTime:
      walk.elapsed >= 0 && walk.elapsed < walkDuration ? walk.elapsed : null,
  };
}
