// The third-person follow camera and the off-screen ball arrow as plain
// math: the rig keeps the camera's
// position and look-at point, and the host side copies them onto the
// scene's PerspectiveCamera (position + lookAt) each frame.
import { angDelta, clamp, lerp3 } from "./math.ts";
import type { Vec3Like } from "./math.ts";

export const BASE_FOV = 55;

/** Pitch the in-match camera must stay inside, and the goal being attacked. */
export interface CameraFrame {
  halfL: number;
  halfW: number;
  /** World x of the goal mouth the followed player is attacking. */
  goalX: number;
  /** View width / height. A narrow window (a phone) uses a higher, shorter rig. */
  aspect?: number;
}

/** What the camera follows. */
export interface FollowTarget {
  x: number;
  z: number;
  vx: number;
  vz: number;
  facing: number;
}

export interface BallLike {
  x: number;
  y: number;
  z: number;
}

export class FollowRig {
  readonly pos: Vec3Like = { x: 0, y: 18, z: -24 };
  readonly look: Vec3Like = { x: 0, y: 0, z: 0 };
  private readonly desired: Vec3Like = { x: 0, y: 0, z: 0 };
  private readonly desiredLook: Vec3Like = { x: 0, y: 0, z: 0 };
  /** Smoothed camera yaw (world angle in the x/z plane). */
  yaw = 0;
  dist = 15;
  height = 9;
  heightOffset = 0;
  manualCamera = false;
  sprintFov = 0;
  fov = BASE_FOV;

  /** Follow `target`; `lookX`/`lookY` are this frame's mouse-look pixels.
   * `frame`, during play, keeps the camera inside the pitch and aims it
   * between the player, the ball and the attacked goal. */
  update(dt: number, target: FollowTarget, ball: BallLike, lookX: number, lookY: number, frame?: CameraFrame): void {
    // Look direction: the way the player faces; the camera swings behind it.
    const mvSpd = Math.hypot(target.vx || 0, target.vz || 0);
    let dirX = Math.cos(target.facing || 0);
    let dirZ = Math.sin(target.facing || 0);
    if (!Number.isFinite(target.facing)) {
      dirX = ball.x - target.x;
      dirZ = ball.z - target.z;
      const bd = Math.hypot(dirX, dirZ);
      if (bd > 0.5) {
        dirX /= bd;
        dirZ /= bd;
      }
    }
    // The camera turns toward the ball once it is a few metres away (so it stays in
    // view and does not circle with every strafe), and toward the facing when close.
    const bx = ball.x - target.x;
    const bz = ball.z - target.z;
    const bdist = Math.hypot(bx, bz);
    const towardBall = Math.min(1, Math.max(0, (bdist - 3) / 6));
    let targetYaw = Math.atan2(dirZ + (bz / (bdist || 1) - dirZ) * towardBall, dirX + (bx / (bdist || 1) - dirX) * towardBall);
    if (lookX || lookY) {
      this.yaw += lookX * 0.0025;
      this.heightOffset = clamp(this.heightOffset - lookY * 0.018, -2.2, 5.5);
      this.manualCamera = true;
    }
    // A run down the wing would otherwise stare along the boards. A small
    // blend toward the attacked goal is enough; a stronger one swings the
    // narrow phone view off the player.
    const aspect = frame?.aspect && frame.aspect > 0 ? frame.aspect : 1.7;
    const narrow = !!frame && aspect < 0.9;
    if (frame && !this.manualCamera) {
      const goalYaw = Math.atan2(-target.z, frame.goalX - target.x);
      const blend = narrow ? 0.12 : 0.2;
      targetYaw = Math.atan2(
        Math.sin(targetYaw) * (1 - blend) + Math.sin(goalYaw) * blend,
        Math.cos(targetYaw) * (1 - blend) + Math.cos(goalYaw) * blend,
      );
    }
    // Before the mouse is used, keep the automatic ball camera; afterwards
    // it becomes a gentle assist that never wrestles control away.
    const yawAssist = this.manualCamera ? 0.42 : 3.2;
    this.yaw += angDelta(targetYaw, this.yaw) * Math.min(1, dt * yawAssist);

    // Behind and above the player. During play the rig sits closer than the
    // cinematic default, and a phone (narrow aspect) rises so the player and
    // the ball fit the short horizontal field instead of sliding off the side.
    const sprinting = mvSpd > 6;
    let extra = 0;
    if (frame && !this.manualCamera) {
      const goalSpan = Math.abs(frame.goalX - target.x);
      extra = Math.min(narrow ? 1.2 : 1.6, Math.max(0, bdist - 10) * 0.08 + Math.max(0, goalSpan - 28) * 0.03);
    }
    let wantDist = sprinting ? 17 : 15;
    let wantHeight = sprinting ? 10 : 9;
    if (frame) {
      wantDist = (sprinting ? (narrow ? 9.2 : 13.6) : (narrow ? 8.5 : 12.5)) + extra * 0.2;
      wantHeight = (sprinting ? (narrow ? 12.2 : 8.2) : (narrow ? 11.5 : 7.6)) + extra;
    }
    this.dist += (wantDist - this.dist) * Math.min(1, dt * 2);
    this.height += (wantHeight + this.heightOffset - this.height) * Math.min(1, dt * 2);
    const d = this.desired;
    d.x = target.x - Math.cos(this.yaw) * this.dist;
    d.y = this.height;
    d.z = target.z - Math.sin(this.yaw) * this.dist;
    // Stay on the grass. A camera past the touchline looks through the boards.
    if (frame) {
      const ix = Math.max(2, frame.halfL - 1.6);
      const iz = Math.max(2, frame.halfW - 1.6);
      const ox = d.x;
      const oz = d.z;
      d.x = clamp(d.x, -ix, ix);
      d.z = clamp(d.z, -iz, iz);
      // Sliding the camera in from behind the boards would leave it beside
      // the player. The lost distance becomes height, so the view stays on them.
      const shove = Math.hypot(d.x - ox, d.z - oz);
      if (shove > 0.4) d.y += Math.min(4.5, shove * 0.4);
    }
    const k = 1 - Math.exp(-6 * dt);
    lerp3(this.pos, d, k);

    const viewDirX = this.manualCamera ? Math.cos(this.yaw) : dirX;
    const viewDirZ = this.manualCamera ? Math.sin(this.yaw) : dirZ;
    const dl = this.desiredLook;
    if (frame && !this.manualCamera) {
      // A short lead toward the ball and the attacked goal. The player is
      // then pulled back onto the view axis: a look point at the far goal
      // puts them outside a phone's horizontal field.
      const gw = narrow ? 0.08 : 0.16;
      const bw = narrow ? 0.2 : 0.26;
      const pw = 1 - gw - bw;
      dl.x = target.x * pw + ball.x * bw + frame.goalX * gw;
      dl.y = 1.1;
      dl.z = target.z * (1 - bw * 0.85) + ball.z * (bw * 0.85);
      const halfH = Math.atan(Math.tan((BASE_FOV * Math.PI) / 360) * Math.max(0.35, aspect));
      containLook(d, dl, target.x, 1, target.z, halfH * 0.3);
    } else {
      dl.x = target.x + viewDirX * 6;
      dl.y = 1.2;
      dl.z = target.z + viewDirZ * 6;
    }
    lerp3(this.look, dl, k);

    // FOV kick at sprint
    const wantFov = sprinting ? 4 : 0;
    this.sprintFov += (wantFov - this.sprintFov) * Math.min(1, dt * 4);
    this.fov = BASE_FOV + this.sprintFov;
  }

  setYaw(y: number): void {
    this.yaw = y;
    this.heightOffset = 0;
    this.manualCamera = false;
  }

  /** Cinematic helper: smoothly frame `point` from `from` (walkout, coin
   * flip, ceremonies, replays). */
  frame(point: Vec3Like, from: Vec3Like, dt: number, speed = 2.5): void {
    const k = Math.min(1, dt * speed);
    lerp3(this.pos, from, k);
    lerp3(this.look, point, k);
  }
}

/** Shrink `look` toward the player until the angle at `cam` is within `maxAng`. */
function containLook(cam: Vec3Like, look: Vec3Like, px: number, py: number, pz: number, maxAng: number): void {
  const vx = px - cam.x;
  const vy = py - cam.y;
  const vz = pz - cam.z;
  const lx = look.x - cam.x;
  const ly = look.y - cam.y;
  const lz = look.z - cam.z;
  const vd = Math.hypot(vx, vy, vz);
  const ld = Math.hypot(lx, ly, lz);
  if (vd < 1e-4 || ld < 1e-4) return;
  const dot = clamp((vx * lx + vy * ly + vz * lz) / (vd * ld), -1, 1);
  const ang = Math.acos(dot);
  if (ang <= maxAng + 1e-4) return;
  const nx = vx / vd;
  const ny = vy / vd;
  const nz = vz / vd;
  const qx = lx / ld;
  const qy = ly / ld;
  const qz = lz / ld;
  // The blend that lands on maxAng. A straight mix overshoots the angle.
  let lo = 0;
  let hi = 1;
  let sx = nx;
  let sy = ny;
  let sz = nz;
  for (let i = 0; i < 14; i++) {
    const t = (lo + hi) * 0.5;
    sx = nx * (1 - t) + qx * t;
    sy = ny * (1 - t) + qy * t;
    sz = nz * (1 - t) + qz * t;
    const sd = Math.hypot(sx, sy, sz) || 1;
    const d2 = clamp((nx * sx + ny * sy + nz * sz) / sd, -1, 1);
    if (Math.acos(d2) > maxAng) hi = t;
    else lo = t;
  }
  const t = lo;
  sx = nx * (1 - t) + qx * t;
  sy = ny * (1 - t) + qy * t;
  sz = nz * (1 - t) + qz * t;
  const sd = Math.hypot(sx, sy, sz) || 1;
  sx /= sd;
  sy /= sd;
  sz /= sd;
  look.x = cam.x + sx * ld;
  look.y = cam.y + sy * ld;
  look.z = cam.z + sz * ld;
}

/** A ball projected to normalized device coordinates (three.js's
 * `Vector3.project`): x, y −1..1 on screen; z > 1 behind the camera or past
 * its far plane. */
export interface Ndc {
  x: number;
  y: number;
  z: number;
}

export interface Arrow {
  visible: boolean;
  /** Window position of the arrow's center. */
  px: number;
  py: number;
  /** How far to turn an up-pointing arrow clockwise (degrees, screen
   * space) so it points toward the ball. */
  angleDeg: number;
}

/** The arrow's clamp: its half size and the bottom band touch controls
 * cover, in window pixels, and the UI scale. */
export interface ArrowBox {
  halfWidth: number;
  halfHeight: number;
  bottomReserve: number;
  scale: number;
}

/** The edge-clamped ball arrow for a projected ball: visible when the ball is behind or outside 92 % / 88 % of the view; the
 * whole arrow and its label stay inside the window and above the touch
 * controls. It points toward the ball (spec.md §5.5). */
export function ballArrow(ndc: Ndc, width: number, height: number, box: ArrowBox, out: Arrow): Arrow {
  const offscreen = ndc.z > 1 || Math.abs(ndc.x) > 0.92 || Math.abs(ndc.y) > 0.88;
  out.visible = offscreen;
  if (!offscreen) return out;
  const ax = ndc.x;
  const ay = ndc.y;
  const m = Math.max(Math.abs(ax) / 0.86, Math.abs(ay) / 0.8, 1e-6);
  const ex = ax / m;
  const ey = ay / m;
  const z = box.scale;
  const px = (ex * 0.5 + 0.5) * width;
  const py = (-ey * 0.5 + 0.5) * height;
  out.px = Math.min(Math.max(px, box.halfWidth + 6 * z), width - box.halfWidth - 6 * z);
  out.py = Math.min(Math.max(py, box.halfHeight + 60 * z), height - box.halfHeight - 6 * z - box.bottomReserve);
  out.angleDeg = (Math.atan2(-ey, ex) * 180) / Math.PI + 90;
  return out;
}
