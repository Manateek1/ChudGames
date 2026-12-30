import * as T from "three";
import { guardOffset, livingGuards, sightHeight } from "./aim";
import { actor } from "./actors";
import { Motion, RunningPose, launchSpeed } from "./motion";
import { materials, Model, crate, disposeGeometry } from "./geometry";
import { harbor } from "./harbor";
import { ocean } from "./ocean";
import { atmosphere, flock, sunDirection } from "./atmosphere";
import { reflections } from "./reflection";
import { attitude } from "./swell";
import { ensign, speedboat, freighter, helicopter, sedan } from "./transport";
import { Fidelity } from "./quality";
import { deckHeight, type Voyage, type Event } from "./simulation";
import {
  clamp,
  onLand,
  pointOnDeck,
  skiff,
  locations,
  distance,
  solid,
  ships,
  local,
  along,
  type Pose,
} from "./world";
import type { Quality } from "./empire";

const cityRange = [112, 152, 196, 260];
const detailRange = [48, 68, 88, 137];

export function createView(
  canvas: HTMLCanvasElement,
  v: Voyage,
  q: Quality,
  touch: boolean,
  reduced: boolean,
) {
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: !touch,
    alpha: false,
    powerPreference: "high-performance",
  });
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(54, 1, 0.055, 355),
    crosshair = new T.Vector2(),
    sight = new T.Raycaster();
  const quality = new Fidelity(q, touch),
    s = v.s;
  const source = materials(),
    { paint } = source;
  const { disposeSky, dome, uniforms } = atmosphere();
  const birds = flock(uniforms.time);
  const mirror = reflections();
  renderer.setClearColor(0, 0);
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  scene.add(dome, birds);
  const fog = new T.FogExp2(0xf3c9a1, 0.0054);
  scene.fog = fog;
  const sun = new T.DirectionalLight(0xffdec1, 3.6);
  sun.shadow.normalBias = 0.032;
  sun.shadow.bias = -0.00024;
  Object.assign(sun.shadow.camera, { left: -24, right: 24, top: 24, bottom: -24, near: 1, far: 118 });
  sun.shadow.camera.updateProjectionMatrix();
  renderer.shadowMap.type = T.PCFShadowMap;
  const bounce = new T.DirectionalLight(0xbadaff, 1.18);
  bounce.position.set(-11, 10, 21);
  scene.add(new T.HemisphereLight(0xeaf5ff, 0xe7c6a5, 1.7), bounce, sun, sun.target);
  const water = ocean(uniforms, mirror.uniforms);
  scene.add(water.mesh);
  const districts = harbor(scene, paint);
  // The small mirror only needs large surfaces, never fittings, decals or crew.
  const reflected = new Set([
    paint.enamel,
    paint.metal,
    paint.plaster,
    paint.facade,
    paint.timber,
    paint.stone,
    paint.leaf,
  ]);
  const reflect = (g: T.Object3D) =>
    g.traverse((m) => {
      if (m instanceof T.HemisphereLight || (m instanceof T.Mesh && reflected.has(m.material)))
        m.layers.enable(1);
    });
  for (const group of scene.children)
    if (group instanceof T.Group || group instanceof T.HemisphereLight) reflect(group);
  const boat = speedboat(paint),
    fly = helicopter(paint);
  const cars = s.cars.map((_, i) => sedan(paint, i));
  const banner = ensign();
  boat.add(banner.flag);
  reflect(boat);
  scene.add(boat, fly.root, ...cars);
  const makeCrate = () => {
    const m = new Model();
    crate(m, 0, 0, 0);
    return m.finish(paint);
  };
  const cargo = makeCrate();
  const load = Array.from({ length: 12 }, (_, i) => {
    const box = cargo.clone();
    box.position.set(
      (i % 2 ? 1 : -1) * 1.15,
      0.05 + Math.floor(i / 4) * 0.66,
      1.13 + Math.floor((i % 4) / 2) * 0.73,
    );
    boat.add(box);
    return box;
  });
  const sailors = Array.from({ length: 4 }, (_, i) => actor(paint, i, "crew", i).root);
  const crew = sailors.map((man, i) => {
    const hand = man.clone();
    hand.position.set(i % 2 ? 1.24 : -1.24, 0, i < 2 ? 1.3 : 3.17);
    boat.add(hand);
    return hand;
  });
  const escort = speedboat(paint, true);
  const escorts = Array.from({ length: 8 }, (_, i) => {
    const g = escort.clone(),
      man = sailors[i % 4].clone();
    man.position.set(-0.64, 0, -0.3);
    g.add(man);
    scene.add(g);
    return g;
  });
  const vessels = ships.map((d, i) => {
    const root = freighter(paint, i);
    const boxes = Array.from({ length: d.loot }, (_, j) => {
      const box = cargo.clone();
      box.position.set((j % 2 ? 1 : -1) * d.w * 0.27, 0.05, Math.floor(j / 2) * 0.85 - 0.5);
      root.add(box);
      return box;
    });
    const guards = Array.from({ length: d.guards }, (_, j) => {
      const person = sailors[(j + i + 2) % 4].clone();
      const offset = guardOffset(d.w, j);
      person.position.set(offset.x, 0.04, offset.z);
      root.add(person);
      return person;
    });
    scene.add(root);
    reflect(root);
    return { root, guards, boxes };
  });
  for (let i = 1; i < 6; i++) {
    const vendor = sailors[i % 4].clone(),
      l = locations[i];
    vendor.position.set(l.x - 1.94, 1, l.z);
    vendor.rotation.y = -Math.PI / 2;
    scene.add(vendor);
  }
  const shadow = new T.Mesh(new T.PlaneGeometry(1.26, 0.87), paint.shade);
  shadow.rotation.x = -Math.PI / 2;
  scene.add(shadow);
  const enemies = s.enemies.map((e, i) => {
    const man = actor(paint, e.kind === "police" ? 3 : 2, "rival", i);
    scene.add(man.root);
    return { ...man, motion: new Motion(), lastSeen: -1 };
  });
  let outfit = s.outfit;
  let hero = actor(paint, outfit, "captain");
  scene.add(hero.root, cargo);
  const laser = new T.BoxGeometry(0.029, 0.029, 1);
  const red = new T.MeshBasicMaterial({ color: 0xff6134 }),
    gold = new T.MeshBasicMaterial({ color: 0xffef9d });
  const flashes = Array.from({ length: 10 }, () => {
    const obj = new T.Mesh(laser, gold);
    obj.visible = false;
    scene.add(obj);
    return { obj, until: 0 };
  });
  let sequence = 0;
  function trace(event: Event) {
    if (!event.from || !event.to) return;
    const slot = flashes[sequence++ % flashes.length],
      beam = slot.obj;
    const { from: a, to: b } = event;
    const hit = event.kind === "impact",
      height = s.player.y + 1.38,
      fromY = hit ? 2.57 : height,
      toY = b.y ?? (hit ? height : 2.57);
    beam.position.set((a.x + b.x) / 2, (fromY + toY) / 2, (a.z + b.z) / 2);
    beam.lookAt(b.x, toY, b.z);
    beam.scale.z = Math.hypot(a.x - b.x, fromY - toY, a.z - b.z);
    beam.material = hit ? red : gold;
    slot.until = s.time + 0.087;
  }
  let tier = -1,
    width = 0,
    height = 0,
    boom = 3.8;
  const pose = new RunningPose();
  function resize() {
    width = Math.max(1, canvas.clientWidth);
    height = Math.max(1, canvas.clientHeight);
    tier = quality.tier;
    const budget = [850000, 1450000, 2500000, 4200000][tier];
    const scale = Math.min(
      window.devicePixelRatio,
      // Touch devices skip MSAA. Spend a little of small screens' spare
      // pixel budget on edges, within the same absolute cost limit.
      (touch ? [1, 1.25, 1.45, 2] : [0.83, 1, 1.45, 2])[tier],
      Math.sqrt(budget / (width * height)),
    );
    renderer.setDrawingBufferSize(width, height, scale);
    camera.aspect = width / height;
    mirror.resize(tier, camera.aspect);
    camera.updateProjectionMatrix();
    const size = [512, 768, 1024, 2048][tier];
    if (sun.shadow.mapSize.width !== size) {
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
      sun.shadow.mapSize.set(size, size);
    }
    renderer.shadowMap.enabled = tier > 0;
    sun.castShadow = tier > 0;
    fog.density = [0.009, 0.0066, 0.0054, 0.0044][tier];
  }
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();
  // Warm the tracer and crew materials before the first encounter.
  let warmed = false;
  const place = (g: T.Object3D, p: Pose, y: number) => {
    g.position.set(p.x, y, p.z);
    g.rotation.y = -p.yaw;
  };
  const eye = new T.Vector3(),
    aim = new T.Vector3();
  function frame(dt: number, firing: boolean) {
    if (tier !== quality.tier) resize();
    if (!warmed) {
      renderer.compile(scene, camera);
      warmed = true;
    }
    const t = s.time,
      p = s.player,
      b = s.boat,
      driving = p.mode === "car",
      air = p.mode === "air",
      helm = p.mode === "helm",
      swim = p.mode === "swim";
    const ray = cameraRay(dt);
    if (s.outfit !== outfit) {
      scene.remove(hero.root);
      disposeGeometry(hero.root);
      outfit = s.outfit;
      hero = actor(paint, outfit, "captain");
      scene.add(hero.root);
    }
    const walking = p.mode === "foot" && !v.climb;
    const aiming = walking && (firing || t - v.lastShot < 0.58);
    if (walking) pose.sample(v.motion, v.jumpSpeed, reduced, aiming ? v.motion.yaw - v.heading : 0);
    hero.root.visible = !(driving || air);
    let floor = p.y;
    if (v.jumpSpeed) {
      floor = onLand(p) ? 1 : 0;
      if (pointOnDeck(b, p, skiff)) floor = deckHeight(b, -1, t);
      for (let i = 0; i < s.ships.length; i++) {
        const ship = s.ships[i];
        if (!ship.respawn && pointOnDeck(ship, p, ships[i])) floor = deckHeight(ship, i, t);
      }
    }
    shadow.visible = hero.root.visible && !swim && !v.climb && floor > 0 && floor <= p.y + 0.1;
    shadow.position.set(p.x, floor + 0.058, p.z);
    shadow.scale.setScalar(1 - 0.29 * clamp(p.y - floor, 0, 1.3));
    place(hero.root, p, swim ? p.y + 0.73 : p.y);
    if (aiming) hero.root.rotation.y = -v.heading;
    else if (walking) hero.root.rotation.y = -v.motion.yaw;
    const kick = reduced ? 0 : Math.max(0, 0.075 - (t - v.lastShot) * 0.7);
    hero.animate(
      walking ? pose : undefined,
      aiming,
      Math.asin(ray.direction.y) + kick,
      reduced && !swim ? 0 : t,
      swim ? "swim" : helm ? "helm" : v.climb ? "climb" : "foot",
    );
    cargo.visible = p.cargo.length > 0 && hero.root.visible && !aiming && !helm && !swim && !v.climb;
    if (cargo.visible) {
      const pos = along(p, v.motion.yaw, -0.29);
      cargo.position.set(pos.x, p.y + pose.pelvis - 0.1, pos.z);
      cargo.rotation.y = -v.motion.yaw;
      cargo.scale.setScalar(0.66);
    }
    banner.update(reduced ? 0 : t);
    place(boat, b, deckHeight(b, -1, t));
    if (!reduced) {
      const tilt = attitude(b, t, 8, 3.8);
      boat.rotation.set(tilt.pitch + Math.abs(b.speed) * 0.0028, -b.yaw, tilt.roll, "YXZ");
      if (p.deck === -1 && !v.climb) {
        const l = local(b, p);
        const lift = l.x * tilt.roll - l.z * boat.rotation.x;
        hero.root.position.y += lift;
        shadow.position.y += lift;
        cargo.position.y += lift;
      }
    }
    crew.forEach((g, i) => {
      g.visible = i < s.team;
    });
    load.forEach((g, i) => {
      g.visible = i < b.cargo.length;
    });
    for (let i = 0; i < escorts.length; i++) {
      const pos = v.escorts[i],
        g = escorts[i];
      g.visible = pos.active && distance(pos, p) < 120;
      if (g.visible) place(g, pos, deckHeight(pos, -1, t));
    }
    for (let i = 0; i < vessels.length; i++) {
      const ship = vessels[i],
        a = s.ships[i];
      const range = distance(a, p);
      ship.root.visible = !a.respawn && range < cityRange[tier] + 48;
      if (!ship.root.visible) continue;
      place(ship.root, a, deckHeight(a, i, t));
      if (!reduced && p.deck !== i) {
        const tilt = attitude(a, t, ships[i].d, ships[i].w);
        ship.root.rotation.set(tilt.pitch * 0.53, -a.yaw, tilt.roll * 0.42, "YXZ");
      } else ship.root.rotation.set(0, -a.yaw, 0, "YXZ");
      const near = range < 58;
      for (let j = 0; j < ship.guards.length; j++) {
        const g = ship.guards[j];
        g.visible = near && !!(livingGuards(a) & (1 << j));
        if (g.visible) g.rotation.y = a.yaw + Math.atan2(a.x - p.x, a.z - p.z);
      }
      for (let j = 0; j < ship.boxes.length; j++) ship.boxes[j].visible = j < a.loot && near;
    }
    for (let i = 0; i < cars.length; i++) {
      const c = s.cars[i],
        g = cars[i];
      g.visible = c.hp > 0 && distance(c, p) < 117;
      place(g, c, 1);
    }
    for (let i = 0; i < enemies.length; i++) {
      const man = enemies[i],
        e = s.enemies[i];
      man.root.visible = e.hp > 0 && distance(e, p) < 60;
      if (man.root.visible) {
        const elapsed = t - man.lastSeen,
          prev = man.root.position;
        if (elapsed > 0.2 || distance(e, prev) > 1) man.motion.stop(e.yaw);
        else if (elapsed > 0) man.motion.advance(elapsed, e.x - prev.x, e.z - prev.z, 0);
        man.lastSeen = t;
        place(man.root, e, 1);
        pose.sample(man.motion, 0, reduced);
        man.animate(pose, e.wake > 0);
      }
    }
    place(fly.root, s.air, air ? p.y : 1);
    fly.rotor.rotation.y = air ? t * 33 : 0.29;
    for (const f of flashes) f.obj.visible = f.until > t;
    for (const block of districts) {
      const d = Math.hypot(p.x - block.x, p.z - clamp(p.z, block.from, block.to));
      block.group.visible = d < cityRange[tier];
      if (block.group.visible) for (const piece of block.detail) piece.visible = d < detailRange[tier];
    }
    dome.position.copy(eye);
    sun.position.set(p.x + sunDirection.x * 53, 25, p.z + sunDirection.z * 53);
    sun.target.position.set(p.x, 0, p.z);
    water.update(t, s, eye, tier, reduced);
    mirror.render(renderer, scene, camera, tier);
    renderer.render(scene, camera);
  }

  function cameraRay(dt: number) {
    const p = s.player,
      driving = p.mode === "car",
      air = p.mode === "air",
      helm = p.mode === "helm",
      swim = p.mode === "swim";
    const speed = helm ? Math.abs(s.boat.speed) : driving ? Math.abs(s.cars[p.car].speed) : air ? 20 : 0;
    const yaw = v.heading,
      sn = Math.sin(yaw),
      cs = Math.cos(yaw);
    const wide = width > height,
      ride = helm || air || driving;
    const shoulder = ride ? 0 : Math.min(wide ? 1.08 : 0.34, (width / height) * 0.64);
    const onSkiff =
      p.mode === "foot" && (p.deck === -1 || (v.jumpSpeed !== 0 && pointOnDeck(s.boat, p, skiff)));
    const desired = air ? 15 : helm ? 11.6 : driving ? 7.6 : swim || onSkiff ? 4.6 : 3.41;
    // Let the captain rise in frame, keeping the landing area visible.
    const lift = v.jumpSpeed ? Math.max(0, 1 - (v.jumpSpeed / launchSpeed) ** 2) : 0;
    const lookY = p.y + (air ? 4.95 : ride ? 1.65 : swim ? 1.71 : onSkiff ? 1.94 : 1.3) - 0.42 * lift;
    const angle = clamp(v.pitch + (air ? 0.41 : ride ? 0.171 : 0), -0.21, 1.1);
    aim.set(p.x + cs * shoulder, lookY, p.z + sn * shoulder);
    let len = desired;
    if (!air)
      for (let i = 0.38; i <= desired; i += 0.25) {
        const point = { x: aim.x - sn * i, z: aim.z + cs * i };
        const parked =
          !driving &&
          s.cars.some(
            (car) => car.hp > 0 && distance(car, point) < 2.2 && Math.abs(local(car, point).x) < 1.14,
          );
        if (
          parked ||
          (distance(s.air, point) < 3 && Math.abs(local(s.air, point).x) < 1.5) ||
          solid(point, 0.21) ||
          s.ships.some((a, j) => {
            if (a.respawn || distance(a, point) > 21) return false;
            const l = local(a, point),
              d = ships[j];
            const cabin = l.z > d.d * 0.15 && l.z < d.d * 0.42 && Math.abs(l.x) < d.w * 0.43;
            const stacks =
              d.type !== "yacht" &&
              l.z < -d.d * 0.088 &&
              l.z > -d.d * 0.344 &&
              Math.abs(l.x) < d.w * 0.378 &&
              Math.abs(l.x) > d.w * 0.08;
            return (
              cabin ||
              stacks ||
              ((swim || p.deck === -1) &&
                Math.abs(l.x) < d.w / 2 + 0.22 &&
                Math.abs(l.z) < d.d / 2 &&
                aim.y + Math.tan(angle) * i < d.h + 0.42)
            );
          })
        ) {
          len = Math.max(0.42, i - 0.26);
          break;
        }
      }
    if (!driving && len < 1.4 && s.cars.some((c) => distance(c, p) < 4)) {
      len = Math.min(2.3, desired);
      aim.y += 0.23;
    }
    if (air) boom = desired;
    boom = Math.min(len, boom + (len - boom) * (1 - Math.exp(-dt * 8)));
    const offset = shoulder * (1 - clamp(boom / 2, 0, 1));
    aim.x -= cs * offset;
    aim.z -= sn * offset;
    // Lift both ends of the camera boom near walls so collisions don't tilt the sight.
    if (!swim) aim.y += 0.72 * clamp((2.5 - boom) / 1.8, 0, 1);
    eye.set(aim.x - sn * boom, Math.max(0.36, aim.y + Math.tan(angle) * boom), aim.z + cs * boom);
    camera.position.copy(eye);
    camera.lookAt(aim);
    const fov = (wide ? 53 : 66) + (reduced ? 0 : speed * 0.47);
    if (Math.abs(fov - camera.fov) > 0.05) {
      camera.fov += (fov - camera.fov) * Math.min(1, dt * 6);
      camera.updateProjectionMatrix();
    }
    camera.updateMatrixWorld();
    sight.setFromCamera(crosshair.set(0, 1 - 2 * sightHeight(p.mode)), camera);
    return sight.ray;
  }
  // Include mouse motion received since the last frame, without advancing camera smoothing twice.
  v.sight = () => cameraRay(0);
  return {
    quality,
    frame,
    trace,
    dispose() {
      v.sight = null;
      observer.disconnect();
      sun.shadow.dispose();
      disposeGeometry(scene);
      for (const g of sailors) disposeGeometry(g);
      disposeGeometry(escort);
      disposeSky();
      dome.material.dispose();
      banner.dispose();
      birds.material.dispose();
      water.dispose();
      mirror.dispose();
      source.dispose();
      red.dispose();
      gold.dispose();
      renderer.dispose();
    },
  };
}
