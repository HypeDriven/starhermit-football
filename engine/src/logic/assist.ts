// Practice help for the lone human: switch onto a teammate who is already
// on the ball, and otherwise drift toward a ball that has got away.
// Online seats stay where the server put them; this module never runs there.

export interface AssistPlayer {
  id: number;
  team: number;
  role: string;
  x: number;
  z: number;
}

export interface AssistBall {
  x: number;
  z: number;
  owner: number | null;
}

/** The seat the lone human should control this step. Stays put while they
 * have the ball or are within 9 m of it, and never moves onto the goalkeeper. */
export function controlSeat(players: readonly AssistPlayer[], ball: AssistBall, myId: number): number {
  const me = players.find((p) => p.id === myId);
  if (!me || ball.owner === myId) return myId;
  const myD = Math.hypot(ball.x - me.x, ball.z - me.z);
  if (myD < 9) return myId;
  let best = myId;
  let bestD = myD;
  for (const p of players) {
    if (p.id === myId || p.team !== me.team || p.role === "GK") continue;
    const d = Math.hypot(ball.x - p.x, ball.z - p.z);
    if (d < bestD) {
      bestD = d;
      best = p.id;
    }
  }
  if (best !== myId && myD - bestD > 6) return best;
  return myId;
}

export interface Pull {
  mx: number;
  mz: number;
  /** No stick or keys: sprint onto the ball. A held direction keeps its own sprint. */
  sprint: boolean;
}

/** World-space nudge toward the ball once it is more than 6 m away.
 * `moving` blends the nudge into the input; standing still runs straight at it.
 * Null when the ball is already close enough to leave the input alone. */
export function pullTowardBall(mx: number, mz: number, me: { x: number; z: number }, ball: { x: number; z: number }, moving: boolean): Pull | null {
  const dx = ball.x - me.x;
  const dz = ball.z - me.z;
  const d = Math.hypot(dx, dz);
  if (d < 6) return null;
  const px = dx / d;
  const pz = dz / d;
  if (!moving) return { mx: px, mz: pz, sprint: true };
  const w = Math.min(0.55, (d - 6) / 24);
  const x = mx * (1 - w) + px * w;
  const z = mz * (1 - w) + pz * w;
  const m = Math.hypot(x, z) || 1;
  const mag = Math.max(0.85, Math.min(1, Math.hypot(mx, mz) || 1));
  return { mx: (x / m) * mag, mz: (z / m) * mag, sprint: false };
}
