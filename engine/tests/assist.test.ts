import { test } from "node:test";
import assert from "node:assert/strict";
import { controlSeat, pullTowardBall } from "../src/logic/assist.ts";
import type { AssistPlayer } from "../src/logic/assist.ts";

const near = (a: number, b: number, eps = 1e-6): boolean => Math.abs(a - b) < eps;

const side: AssistPlayer[] = [
  { id: 0, team: 0, role: "GK", x: -20, z: 0 },
  { id: 1, team: 0, role: "MF", x: 8, z: 1 },
  { id: 2, team: 0, role: "FW", x: -12, z: 0 },
  { id: 3, team: 1, role: "FW", x: 9, z: 0 },
];

test("control switches to the closer teammate, not the keeper or an opponent", () => {
  assert.equal(controlSeat(side, { x: 8.4, z: 1, owner: 1 }, 2), 1);
  assert.equal(controlSeat(side, { x: -11, z: 0, owner: null }, 2), 2);
  assert.equal(controlSeat(side, { x: 8.4, z: 1, owner: 2 }, 2), 2);
  assert.equal(controlSeat(
    [{ id: 0, team: 0, role: "FW", x: 0, z: 0 }, { id: 1, team: 1, role: "FW", x: 20, z: 0 }],
    { x: 20, z: 0, owner: 1 },
    0,
  ), 0);
  // The keeper is closer, but the human stays on the outfield seat.
  assert.equal(controlSeat(
    [{ id: 0, team: 0, role: "GK", x: 15, z: 0 }, { id: 1, team: 0, role: "FW", x: 0, z: 0 }],
    { x: 15.2, z: 0, owner: 0 },
    1,
  ), 1);
});

test("a distant ball pulls a lone human in, and a close one does not", () => {
  const far = pullTowardBall(0, 0, { x: 0, z: 0 }, { x: 20, z: 0 }, false);
  assert.ok(far);
  assert.equal(far.sprint, true);
  assert.ok(near(far.mx, 1) && near(far.mz, 0));
  assert.equal(pullTowardBall(1, 0, { x: 0, z: 0 }, { x: 3, z: 0 }, true), null);
  const blend = pullTowardBall(0, 1, { x: 0, z: 0 }, { x: 30, z: 0 }, true);
  assert.ok(blend && blend.mx > 0.4 && blend.sprint === false);
});
