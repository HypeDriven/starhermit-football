// The match ball (a canvas-drawn pentagon pattern on a sphere) and the
// kickoff coin, for matches, the menu's backdrop and replays.
import { CylinderGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, RingGeometry, SphereGeometry } from "starhermit:scene";
import { ResourceBag, canvasTexture, makeCanvas } from "./resources.ts";

export interface Prop {
  readonly mesh: Mesh;
  dispose(): void;
}

export function makeBall(radius: number): Prop {
  const bag = new ResourceBag();
  const [cv, g] = makeCanvas(128, 128);
  g.fillStyle = "#f4f4f4";
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = "#1c1c1c";
  for (let i = 0; i < 9; i++) {
    const x = (i % 3) * 43 + 21;
    const y = Math.floor(i / 3) * 43 + 21;
    g.beginPath();
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2 - Math.PI / 2;
      if (k) g.lineTo(x + Math.cos(a) * 11, y + Math.sin(a) * 11);
      else g.moveTo(x + Math.cos(a) * 11, y + Math.sin(a) * 11);
    }
    g.fill();
  }
  const tex = bag.add(canvasTexture(cv));
  tex.anisotropy = 4;
  const mesh = new Mesh(
    bag.add(new SphereGeometry(radius, 24, 18)),
    // glossy match ball: clearcoat catches the floodlights (and the stadium reflections)
    bag.add(new MeshPhysicalMaterial({ map: tex, roughness: 0.5, clearcoat: 0.9, clearcoatRoughness: 0.12 })),
  );
  mesh.castShadow = true;
  return { mesh, dispose: () => { mesh.removeFromParent(); bag.dispose(); } };
}

export function makeCoin(): Prop {
  const bag = new ResourceBag();
  const mesh = new Mesh(
    bag.add(new CylinderGeometry(0.12, 0.12, 0.02, 24)),
    // gold: it shines with the stadium environment (Reflections)
    bag.add(new MeshStandardMaterial({ color: 0xf7d774, metalness: 0.9, roughness: 0.25 })),
  );
  mesh.visible = false;
  return { mesh, dispose: () => { mesh.removeFromParent(); bag.dispose(); } };
}

export type MarkerMode = "you" | "mate" | "opp" | "loose";

const MARKER_COLOR: Record<MarkerMode, number> = {
  you: 0xffd54a,
  mate: 0x4aa3ff,
  opp: 0xff5a4a,
  loose: 0xf4f7fb,
};

export interface BallMarkers {
  readonly object: Group;
  place(ballX: number, ballZ: number, feetX: number, feetZ: number, mode: MarkerMode, dt: number): void;
  setVisible(show: boolean): void;
  dispose(): void;
}

/** A ground ring and a short column on the ball, plus a feet ring while
 * the local player has it. The ball itself stays match-sized. */
export function makeBallMarkers(): BallMarkers {
  const bag = new ResourceBag();
  const flat = (opacity: number): Record<MarkerMode, MeshBasicMaterial> => {
    const out = {} as Record<MarkerMode, MeshBasicMaterial>;
    for (const mode of ["you", "mate", "opp", "loose"] as const) {
      out[mode] = bag.add(new MeshBasicMaterial({
        color: MARKER_COLOR[mode], transparent: true, opacity, depthWrite: false, side: DoubleSide,
      }));
    }
    return out;
  };
  const ringMat = flat(0.92);
  const beamMat = flat(0.38);
  const lay = (mesh: Mesh): Mesh => {
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = 0.08;
    mesh.renderOrder = 4;
    return mesh;
  };
  const inner = lay(new Mesh(bag.add(new RingGeometry(0.48, 0.78, 40)), ringMat.loose));
  const outer = lay(new Mesh(bag.add(new RingGeometry(1.05, 1.32, 48)), ringMat.loose));
  const feet = lay(new Mesh(bag.add(new RingGeometry(0.72, 1.08, 40)), ringMat.you));
  const beacon = new Mesh(bag.add(new CylinderGeometry(0.055, 0.09, 2.5, 10)), beamMat.loose);
  beacon.position.y = 1.3;
  beacon.renderOrder = 3;
  const object = new Group();
  object.add(inner, outer, feet, beacon);
  let phase = 0;
  return {
    object,
    place(ballX, ballZ, feetX, feetZ, mode, dt): void {
      phase += dt;
      const pulse = 1 + Math.sin(phase * 5) * (mode === "you" ? 0.08 : 0.035);
      inner.position.x = outer.position.x = beacon.position.x = ballX;
      inner.position.z = outer.position.z = beacon.position.z = ballZ;
      inner.material = outer.material = ringMat[mode];
      beacon.material = beamMat[mode];
      inner.scale.set(pulse, pulse, 1);
      outer.scale.set(pulse, pulse, 1);
      const mine = mode === "you";
      feet.visible = mine;
      if (mine) {
        feet.position.x = feetX;
        feet.position.z = feetZ;
        const feetPulse = 1 + Math.sin(phase * 5) * 0.07;
        feet.scale.set(feetPulse, feetPulse, 1);
      }
    },
    setVisible(show: boolean): void {
      object.visible = show;
    },
    dispose(): void {
      object.removeFromParent();
      bag.dispose();
    },
  };
}

/** The ball rolls with its ground velocity. */
export function rollBall(mesh: Mesh, x: number, y: number, z: number, vx: number, vz: number, dt: number, spin: { x: number; z: number }): void {
  mesh.position.set(x, y, z);
  spin.x += vx * dt * 2;
  spin.z -= vz * dt * 2;
  mesh.rotation.set(spin.x, 0, spin.z);
}
