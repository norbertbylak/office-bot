import type { WalkRoute } from "../layout/workshop";

// Seconds from departure. Turns take place while the pet is standing still.
const turn = 0.55;
const stride = 2.2;
const pause = 0.9;
export const walkDuration = 3 * turn + 2 * stride + pause;

export function turnTowards(from: number, to: number, fraction: number) {
  const difference = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  const eased = fraction * fraction * (3 - 2 * fraction);
  return from + difference * eased;
}

export function walkPose(
  time: number,
  homeYaw: number,
  route: WalkRoute,
  returnYaw = homeYaw,
) {
  let phase = Math.max(0, time);
  const out = Math.atan2(route.dx, route.dz);
  const back = out + Math.PI;
  if (phase < turn)
    return {
      progress: 0,
      yaw: turnTowards(homeYaw, out, phase / turn),
      walking: false,
    };
  phase -= turn;
  if (phase < stride)
    return { progress: phase / stride, yaw: out, walking: true };
  phase -= stride;
  if (phase < pause) return { progress: 1, yaw: out, walking: false };
  phase -= pause;
  if (phase < turn)
    return {
      progress: 1,
      yaw: turnTowards(out, back, phase / turn),
      walking: false,
    };
  phase -= turn;
  if (phase < stride)
    return { progress: 1 - phase / stride, yaw: back, walking: true };
  phase -= stride;
  return {
    progress: 0,
    yaw: turnTowards(back, returnYaw, Math.min(1, phase / turn)),
    walking: false,
  };
}
