import * as THREE from 'three';
import { PLAYER_SPRINT_SPEED } from './constants';
import type { Actor } from './runtimeTypes';

export function createMotion() {
  return {
    kick: 0, flash: 0, flinch: 0, land: 0, draw: 0, place: 0,
    jump: 0, wasAirborne: true, forward: 0, side: 0, pitch: 0, aim: 0,
    reload: 0, reach: 0, swing: 0, remoteAim: false, remoteItem: '', remoteReload: 0
  };
}

export type OperatorMotion = ReturnType<typeof createMotion>;

export function kickShot(actor: Actor) {
  actor.motion.kick = 1;
  actor.motion.flash = 0.085;
}

const down = new THREE.Vector3(0, -1, 0);
const direction = new THREE.Vector3();
const xAxis = new THREE.Vector3(1, 0, 0);
const bend = new THREE.Quaternion();

// Two equal-length segments. Aim the shoulder at the wrist, then fold the
// elbow back along the same arc to keep the hand on the moving prop.
function reach(shoulder: THREE.Group, elbow: THREE.Group, x: number, y: number, z: number) {
  direction.set(x, y, z).sub(shoulder.position);
  const angle = Math.acos(Math.min(1, direction.length() / 0.8));
  shoulder.quaternion.setFromUnitVectors(down, direction.normalize())
    .multiply(bend.setFromAxisAngle(xAxis, angle));
  elbow.rotation.x = -2 * angle;
}

function leg(hip: THREE.Group, knee: THREE.Group, stride: number, lift: number,
  forward: number, side: number, tuck: number) {
  const flex = 0.12 + lift * 0.93 + tuck;
  hip.rotation.set(-stride * forward - flex * 0.55, 0, stride * side);
  knee.rotation.x = flex;
}

function showFlash(item: THREE.Object3D | null, flash: number) {
  const light = item?.getObjectByName('muzzleFlash');
  if (!light) return;
  light.visible = flash > 0;
  if (light.visible) light.scale.set(0.7 + flash * 6, 0.7 + flash * 6, 1 + flash * 16);
}

// All action clocks advance once per simulation step, including in first person.
export function animateOperator(actor: Actor, dt: number, time: number, detailed: boolean,
  reloadRemaining: number, reloadDuration: number, aiming: boolean) {
  const m = actor.motion;
  const dropping = actor.spawnState === 'parachuting';
  const airborne = dropping || !actor.grounded;
  const dx = actor.position.x - actor.lastPosition.x;
  const dz = actor.position.z - actor.lastPosition.z;
  const distance = Math.hypot(dx, dz);
  actor.lastPosition.copy(actor.position);
  const speed = airborne ? 0 : Math.min(1, distance / (PLAYER_SPRINT_SPEED * dt));
  const ease = 1 - Math.exp(-14 * dt);
  actor.moveBlend += (speed - actor.moveBlend) * ease;
  if (distance > 0.001 && !airborne) {
    const sin = Math.sin(actor.yaw);
    const cos = Math.cos(actor.yaw);
    m.forward += ((dx * sin + dz * cos) / distance - m.forward) * ease;
    m.side += ((dx * cos - dz * sin) / distance - m.side) * ease;
  }
  const run = actor.moveBlend;
  actor.stepTime += dt * (3.5 + 10 * run);
  m.aim += (Number(aiming) - m.aim) * ease;
  m.jump += (Number(airborne && !dropping) - m.jump) * ease;
  if (!airborne && m.wasAirborne) m.land = 1;
  m.wasAirborne = airborne;
  const root = actor.visualRoot;
  const prop = actor.heldItemRoot;
  if (!detailed) {
    // Lower quality hides the limbs. Clear any last near-camera lean or flash.
    root.position.set(0, 0, 0);
    root.rotation.set(0, 0, 0);
    actor.headMesh.rotation.set(0, 0, 0);
    actor.headMesh.children[0].position.z = 0;
    actor.bodyMesh.rotation.set(0, 0, 0);
    prop.position.set(-0.45, 1.55, 0.5);
    prop.rotation.set(0, 0, 0);
    showFlash(actor.heldItemMesh, 0);
  } else {
    const phase = actor.stepTime;
    const twist = Math.sin(phase) * run;
    const stride = twist * 0.75;
    const lift = Math.cos(phase) * run;
    const breath = Math.sin(time * 2.7 + actor.teamId) * 0.012;
    const crouch = m.land * 0.95;
    const lean = dropping ? 0.18 : 0.13 * run * m.forward + crouch * 0.16;
    const reload = reloadDuration > 0 ? 1 - THREE.MathUtils.clamp(reloadRemaining / reloadDuration, 0, 1) : 1;
    // Ease into the inspection pose, reach down, then settle back to idle.
    m.reload = reload < 1 ? Math.sin(Math.PI * reload) : 0;
    m.reach = reload > 0.19 && reload < 0.75
      ? Math.sin(Math.PI * THREE.MathUtils.smoothstep(reload, 0.19, 0.75)) : 0;
    const chop = 1 - actor.harvestCooldown / 0.55;
    m.swing = actor.heldItemKey === 'harvest' && actor.harvestCooldown > 0
      ? Math.sin(chop * Math.PI * 2) * Math.sin(chop * Math.PI) : 0;

    root.position.set(twist * 0.04, breath + Math.abs(lift) * 0.07 - crouch * 0.14, 0);
    root.rotation.set(0, -twist * 0.09 + m.swing * 0.38, -m.side * run * 0.1 + m.flinch * 0.09);
    actor.bodyMesh.rotation.set(lean - m.kick * 0.08 - m.flinch * 0.14, twist * 0.13, 0);
    actor.headMesh.rotation.set(-m.pitch * 0.65 + m.reload * 0.23, twist * 0.07, m.flinch * 0.1);
    actor.headMesh.children[0].position.z = lean * 0.52;
    leg(actor.leftLegPivot, actor.leftKnee, stride, Math.max(0, lift), m.forward, m.side,
      crouch + m.jump * 1.25 + (dropping ? 0.72 : 0));
    leg(actor.rightLegPivot, actor.rightKnee, -stride, Math.max(0, -lift), m.forward, m.side,
      crouch + m.jump * 0.42 + (dropping ? 0.52 : 0));

    if (dropping) {
      const sway = Math.sin(time * 3) * 0.05;
      reach(actor.leftArmPivot, actor.leftElbow, 0.68, 2.32 + sway, 0.28);
      reach(actor.rightArmPivot, actor.rightElbow, -0.68, 2.32 - sway, 0.28);
      actor.parachuteGroup.rotation.z = sway * 0.36;
    } else {
      const tool = actor.heldItemKey === 'harvest';
      const building = actor.heldItemKey === 'build';
      const dip = m.draw * 0.34 + m.place * 0.11;
      const pitch = m.pitch * 0.75;
      prop.position.set((building ? -0.33 : -0.49) + m.aim * 0.11 - m.reload * 0.08 + m.swing * 0.22,
        1.62 + pitch * 0.36 + m.aim * 0.19 + m.reload * 0.19 - dip + m.kick * 0.10 +
          m.swing * 0.54 + (tool ? -0.26 + twist * 0.12 : 0),
        0.53 - m.kick * 0.18 - m.reload * 0.18 + m.place * 0.18 + (tool ? -twist * 0.19 : 0));
      prop.rotation.set(-pitch - m.kick * 0.32 - m.reload * 0.44 + m.draw * 0.66 - m.swing * 1.52,
        -0.04 - m.reload * 0.6 + twist * 0.08, (tool ? 0.38 : -0.08) - m.reload * 0.8 + m.swing * 0.32);
      const p = prop.position;
      reach(actor.rightArmPivot, actor.rightElbow, p.x, p.y - (tool ? 0 : 0.13), p.z);
      if (tool) {
        reach(actor.leftArmPivot, actor.leftElbow, 0.49, 1.12 + m.swing * 0.15, 0.16 + twist * 0.35);
      } else {
        reach(actor.leftArmPivot, actor.leftElbow, p.x + (building ? 0.45 : 0.22) + m.reach * 0.34,
          p.y - 0.09 - m.reach * 0.52, p.z + (building ? 0 : 0.15) - m.reach * 0.23);
      }
      showFlash(actor.heldItemMesh, m.flash);
    }
  }
  m.flash = Math.max(0, m.flash - dt);
  m.kick *= Math.exp(-15 * dt);
  m.land = Math.max(0, m.land - dt * 3.8);
  m.draw = Math.max(0, m.draw - dt * 3.9);
  m.place = Math.max(0, m.place - dt * 4);
  m.flinch = Math.max(0, m.flinch - dt * 5);
}

export function animateView(item: THREE.Group, actor: Actor, sway: THREE.Vector2) {
  const m = actor.motion;
  const bob = Math.sin(actor.stepTime) * actor.moveBlend;
  const bounce = Math.abs(Math.cos(actor.stepTime)) * actor.moveBlend;
  item.position.set(bob * 0.048 + sway.x * 1.6 - m.reload * 0.19 + m.swing * 0.32,
    bounce * 0.05 + sway.y * 1.6 + m.kick * 0.09 + m.reload * 0.15 -
      m.draw * 0.36 - m.land * 0.15 - m.jump * 0.06 + m.swing * 0.36,
    m.kick * 0.21 - m.reload * 0.32);
  item.rotation.set(0.02 + sway.y * 2 + m.kick * 0.26 + m.reload * 0.19 - m.draw * 0.45 + m.swing * 1.2,
    sway.x * 1.8 - m.reload * 0.85, bob * 0.05 - sway.x * 3 + m.reload * 1.02 + m.flinch * 0.08);
  const hand = item.getObjectByName('supportHand');
  hand?.position.set(m.reach * 0.08, -m.reach * 0.33, m.reach * 0.32);
  const part = item.getObjectByName('reloadProp');
  if (part) part.position.y = -0.2 - m.reach * 0.48;
  showFlash(item, m.flash);
}
