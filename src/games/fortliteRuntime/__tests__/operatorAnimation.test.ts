import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { FIXED_TIMESTEP } from '../content';
import { animateOperator, animateView, createMotion, kickShot } from '../operatorAnimation';
import type { Actor } from '../runtimeTypes';

function operator() {
  const group = () => new THREE.Group();
  const flash = group();
  flash.name = 'muzzleFlash';
  return {
    position: new THREE.Vector3(), lastPosition: new THREE.Vector3(), yaw: 0,
    motion: createMotion(), stepTime: 0, moveBlend: 0, teamId: 0,
    spawnState: 'grounded', grounded: true, harvestCooldown: 0,
    heldItemRoot: group(), heldItemKey: 'ranger-rifle', heldItemMesh: group().add(flash),
    visualRoot: group(), parachuteGroup: group(), headMesh: group().add(group()), bodyMesh: group(),
    leftLegPivot: group(), rightLegPivot: group(), leftKnee: group(), rightKnee: group(),
    leftArmPivot: group(), rightArmPivot: group(), leftElbow: group(), rightElbow: group()
  } as unknown as Actor;
}

function step(a: Actor, remaining = 0) {
  animateOperator(a, FIXED_TIMESTEP, 1, true, remaining, 2, false);
}

describe('FortLite operator poses', () => {
  it('strides in opposite phases, tucks during a jump and settles on landing', () => {
    const a = operator();
    for (let i = 0; i < 20; i++) {
      a.position.z += 0.4;
      step(a);
    }
    expect(a.moveBlend).toBeGreaterThan(0.95);
    expect(Math.abs(a.leftLegPivot.rotation.x - a.rightLegPivot.rotation.x)).toBeGreaterThan(0.2);
    a.grounded = false;
    for (let i = 0; i < 10; i++) step(a);
    expect(a.leftKnee.rotation.x).toBeGreaterThan(1);
    a.grounded = true;
    step(a);
    expect(a.visualRoot.position.y).toBeLessThan(-0.08);
    for (let i = 0; i < 20; i++) step(a);
    expect(a.motion.land).toBe(0);
    expect(a.moveBlend).toBeLessThan(0.01);
  });

  it('shows a shot in both perspectives for multiple frames, then recovers', () => {
    const a = operator();
    const view = a.heldItemMesh!.clone() as THREE.Group;
    kickShot(a);
    for (let i = 0; i < 2; i++) {
      step(a);
      animateView(view, a, new THREE.Vector2());
      expect(a.heldItemMesh!.getObjectByName('muzzleFlash')!.visible).toBe(true);
      expect(view.getObjectByName('muzzleFlash')!.visible).toBe(true);
      expect(a.heldItemRoot.position.z).toBeLessThan(0.53);
    }
    for (let i = 0; i < 15; i++) step(a);
    animateView(view, a, new THREE.Vector2());
    expect(view.getObjectByName('muzzleFlash')!.visible).toBe(false);
    expect(a.motion.kick).toBeLessThan(0.001);
  });

  it('coordinates both views with reload progress and resets on cancellation', () => {
    const a = operator();
    const hand = new THREE.Group();
    hand.name = 'supportHand';
    const view = new THREE.Group().add(hand);
    step(a, 1);
    animateView(view, a, new THREE.Vector2());
    expect(hand.position.y).toBeLessThan(-0.25);
    expect(Math.abs(a.heldItemRoot.rotation.z)).toBeGreaterThan(0.7);
    step(a, 0);
    animateView(view, a, new THREE.Vector2());
    expect(hand.position.length()).toBe(0);
    expect(a.motion.reload).toBe(0);
    expect(view.rotation.z).toBe(0);
  });

  it('swings only the harvesting tool and pushes the tablet forward on placement', () => {
    const a = operator();
    a.heldItemKey = 'harvest';
    a.harvestCooldown = 0.4;
    step(a);
    expect(Math.abs(a.motion.swing)).toBeGreaterThan(0.5);
    a.heldItemKey = 'build';
    a.motion.place = 1;
    step(a);
    expect(a.motion.swing).toBe(0);
    expect(a.heldItemRoot.position.z).toBeGreaterThan(0.65);
  });
});
