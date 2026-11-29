import * as T from "three";
import type { FarmObject } from "./buildings";
import { pickFarm, instancePosition, type MapSelection, type Pick } from "./picking";
import { clamp } from "../../engine/math";
import { RollingFps, shouldSkipFrame } from "../../engine/fps";
import type { GraphicsQuality } from "../../types/arcade";
import { fishYield, wheelRunning } from "./oxygen";
import { DAY, MAX_LEVEL, night, orderSize, type Farm, type Station } from "./farm";
import { addFootpath } from "./paths";
import { eveningLights } from "./evening";
import { paintWater } from "./water";
import { fishSchools } from "./carpModels";
import { festivalDecor } from "./garden";
import { BITE_AT, landmarks } from "./village";
import { crate, dock, house, landscape, sculpt, tree } from "./models";

const tau = Math.PI * 2;
function slab(parent: T.Object3D, points: number[][], top: number, depth: number, color: string) {
  const shape = new T.Shape();
  points.forEach(([x, z], i) => (i ? shape.lineTo(x, -z) : shape.moveTo(x, -z)));
  shape.closePath();
  const geo = new T.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
  geo.rotateX(-Math.PI / 2);
  const m = new T.Mesh(geo, new T.MeshStandardMaterial({ color, flatShading: true }));
  m.position.y = top - depth;
  m.castShadow = m.receiveShadow = true;
  parent.add(m);
  return m;
}
function field(w: number, d: number) {
  return Array.from({ length: 64 }, (_, i) => {
    const a = (i * tau) / 64,
      c = Math.cos(a),
      s = Math.sin(a),
      r = 1 + 0.012 * Math.sin(a * 5) + 0.009 * Math.cos(a * 7);
    return [w * Math.sign(c) * Math.abs(c) ** 0.51 * r, d * Math.sign(s) * Math.abs(s) ** 0.51 * r];
  });
}
function shore(w: number, d: number) {
  return Array.from({ length: 48 }, (_, i) => {
    const a = (i * tau) / 48,
      c = Math.cos(a),
      s = Math.sin(a),
      wiggle = 1 + 0.022 * Math.sin(a * 5) + 0.014 * Math.cos(a * 3);
    return [w * Math.sign(c) * Math.abs(c) ** 0.87 * wiggle, d * Math.sign(s) * Math.abs(s) ** 0.83 * wiggle];
  });
}
export function createPond(
  host: HTMLElement,
  quality: GraphicsQuality,
  onFeed: () => void,
  onFps: (n: number) => void,
  onSelect: (item: MapSelection | null) => void,
) {
  const renderer = new T.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
  renderer.setPixelRatio(Math.min(devicePixelRatio, quality === "high" ? 2 : 1.35));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = quality === "high";
  renderer.shadowMap.needsUpdate = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  host.appendChild(renderer.domElement);
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(-12, 12, 9, -9, 0.1, 150);
  const sun = new T.DirectionalLight("#fff2d2", 2.45);
  sun.position.set(-8, 18, 7);
  sun.castShadow = true;
  const shadowSize = quality === "low" ? 512 : 1024;
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 12, bottom: -12 });
  sun.shadow.normalBias = 0.025;
  const sky = new T.HemisphereLight("#fff9e6", "#889d84", 1.45);
  scene.add(sun, sky);
  const ground = new T.Mesh(new T.PlaneGeometry(180, 180), new T.ShadowMaterial({ opacity: 0.24 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -1.48;
  ground.receiveShadow = true;
  scene.add(ground);
  slab(scene, field(9.45, 7), -1.04, 0.42, "#ad835d");
  slab(scene, field(9.5, 7.05), -0.4, 0.69, "#c89868");
  slab(scene, field(9.52, 7.07), -0.18, 0.23, "#ad9157");
  const turf = slab(scene, field(9.56, 7.11), 0.07, 0.27, "#d9e78c");
  const grassMap = new T.TextureLoader().load("/pond/meadow.webp", () => {
    dirty = true;
  });
  grassMap.wrapS = grassMap.wrapT = T.RepeatWrapping;
  grassMap.repeat.set(0.27, 0.27);
  grassMap.colorSpace = T.SRGBColorSpace;
  grassMap.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  turf.material.map = grassMap;
  slab(scene, shore(7.28, 3.96), 0.09, 0.05, "#cfc98e");
  const shallows = slab(scene, shore(6.98, 3.71), 0.136, 0.045, "#299b9e");
  const tintWater = paintWater(shallows.material);
  const scenery = sculpt(scene);
  addFootpath(scene);
  const lighting = eveningLights(scene);
  function structure(id: FarmObject) {
    const group = new T.Group();
    group.userData.farmObject = id;
    scene.add(group);
    return sculpt(group);
  }
  const farmhouse = structure("farmhouse"),
    market = structure("market"),
    jetty = structure("jetty");
  landscape(scenery.put, farmhouse.put, market.put, jetty.put);
  farmhouse.finish();
  market.finish();
  jetty.finish();
  scenery.finish();
  // Produce appears in the three market trays as the current order fills.
  const produce = new T.InstancedMesh(
    new T.DodecahedronGeometry(0.5),
    new T.MeshStandardMaterial({ roughness: 0.9 }),
    12,
  );
  const item = new T.Object3D();
  for (let i = 0; i < 12; i++) {
    item.position.set(
      4.1 + Math.floor(i / 4) * 0.8 + ((i % 2) - 0.5) * 0.22,
      1.02,
      4.95 + (Math.floor(i / 2) % 2) * 0.25,
    );
    item.scale.set(0.23, 0.18, 0.23);
    item.updateMatrix();
    produce.setMatrixAt(i, item.matrix);
    produce.setColorAt(i, new T.Color(i % 2 ? "#e6bc57" : "#de8e48"));
  }
  produce.computeBoundingSphere();
  produce.userData.farmObject = "market";
  scene.add(produce);
  const upgrades: Partial<Record<Station, T.Group>> = {};
  function model(id: Station, make: (part: ReturnType<typeof sculpt>["put"]) => void) {
    const g = new T.Group();
    scene.add(g);
    g.userData.farmObject = id;
    upgrades[id] = g;
    const batch = sculpt(g);
    make(batch.put);
    batch.finish();
  }
  model("ducks", (p) => {
    dock(p, 4.9, -4, 8);
    house(p, 4.9, -3.65, 0.72, "#b85f42", 0.42);
  });
  model("nursery", (p) => {
    for (let i = 0; i < 2; i++) {
      const z = 3.2 + i * 0.7;
      p("box", "#9f704b", -1, 0.22, z, 2.9, 0.24, 0.75);
      p("box", "#83beaa", -1, 0.35, z, 2.68, 0.04, 0.58);
      for (let j = 0; j < 6; j++) p("box", "#efcf8e", -2.3 + j * 0.49, 0.39, z, 0.035, 0.035, 0.66);
    }
  });
  model("dike", (p) => {
    for (let i = 0; i < 4; i++) tree(p, -2.2 + i * 1.68, -5.88, 0.82, true);
    crate(p, 2.2, -4.55, 0.7);
  });
  model("wheel", (p) => {
    for (const x of [-6.4, -5.26]) p("box", "#986c46", x, 0.61, 0.6, 0.15, 1.25, 0.23);
    p("box", "#594f37", -5.83, 1.09, 0.6, 1.65, 0.16, 0.16);
  });
  const festival = landmarks.map((_, i) => {
    const group = new T.Group();
    const batch = sculpt(group);
    group.userData.farmObject = landmarks[i].id;
    festivalDecor(batch.put, i + 1);
    batch.finish();
    scene.add(group);
    return group;
  });
  const float = new T.Group(),
    tackle = sculpt(float);
  tackle.put("ball", "#fff1b3", 0, 0.04, 0, 0.24, 0.24, 0.24);
  tackle.put("ball", "#ed4a27", 0, 0.126, 0, 0.2, 0.14, 0.2);
  tackle.put("post", "#e44526", 0, 0.24, 0, 0.041, 0.2, 0.041);
  tackle.finish();
  scene.add(float);
  const rod = structure("jetty");
  for (let j = 0; j < 8; j++)
    rod.put(
      "post",
      "#ab772e",
      -1.55,
      0.62 + j * 0.16,
      2.42 - j * 0.123,
      0.053 - j * 0.003,
      0.215,
      0.053 - j * 0.003,
      -0.61,
    );
  rod.finish();
  const lineGeometry = new T.BufferGeometry().setFromPoints([
    new T.Vector3(-1.55, 1.83, 1.49),
    new T.Vector3(-1.52, 0.55, 0.9),
    new T.Vector3(-1.51, 0.28, 0.62),
  ]);
  const lineMaterial = new T.LineBasicMaterial({ color: "#f4e5b8", transparent: true, opacity: 0.8 });
  const line = new T.Line(lineGeometry, lineMaterial);
  line.frustumCulled = false;
  scene.add(line);
  const linePoints = lineGeometry.getAttribute("position");
  let lowDawn = false;
  let casting = false,
    castAge = 0;
  const wheel = new T.Group();
  scene.add(wheel);
  wheel.position.set(-5.83, 1.08, 0.6);
  wheel.userData.farmObject = "wheel";
  const paddles = sculpt(wheel);
  for (let i = 0; i < 8; i++) {
    const a = (i * tau) / 8;
    paddles.put("box", "#bd874e", 0, Math.cos(a) * 0.65, Math.sin(a) * 0.65, 1.02, 0.13, 0.37, a);
    paddles.put("box", "#745237", 0, 0, 0, 0.13, 1.4, 0.09, a);
  }
  for (const x of [-0.46, 0.46]) {
    paddles.put("ring", "#af732b", x, 0, 0, 1.58, 1.58, 1.58, 0, 0, Math.PI / 2);
    paddles.put("post", "#d39746", x, 0, 0, 0.24, 0.19, 0.24, 0, 0, Math.PI / 2);
  }
  paddles.finish();

  const schools = fishSchools(scene);
  const ducks = Array.from({ length: 5 }, () => {
    const g = new T.Group(),
      b = sculpt(g);
    g.userData.farmObject = "ducks";
    scene.add(g);
    b.put("ball", "#fff4d3", 0, 0.16, 0, 0.59, 0.35, 0.39);
    b.put("ball", "#fff5d7", 0.23, 0.36, 0, 0.3, 0.32, 0.3);
    b.put("box", "#e89a42", 0.41, 0.32, 0, 0.15, 0.075, 0.16);
    b.put("stone", "#f9e7c3", -0.24, 0.24, 0, 0.24, 0.19, 0.23, 0, 0, -0.4);
    for (const z of [-0.124, 0.124]) b.put("ball", "#332f28", 0.29, 0.4, z, 0.048, 0.048, 0.048);
    b.finish();
    return g;
  });
  let deliveryTime = 4;
  const porter = new T.Group();
  const carrier = sculpt(porter);
  carrier.put("post", "#384d41", -0.08, 0.29, 0, 0.14, 0.43, 0.15);
  carrier.put("post", "#384d41", 0.08, 0.29, 0.06, 0.14, 0.43, 0.15);
  carrier.put("box", "#477f77", 0, 0.6, 0, 0.4, 0.44, 0.26);
  carrier.put("ball", "#bf9166", 0, 0.92, 0, 0.26, 0.31, 0.26);
  carrier.put("cone", "#d6b45e", 0, 1.09, 0, 0.59, 0.24, 0.59);
  carrier.put("box", "#a67a4a", 0, 0.51, -0.22, 0.41, 0.36, 0.27);
  carrier.finish();
  scene.add(porter);
  if (quality !== "high") {
    for (const prop of [...ducks, wheel, porter])
      prop.traverse((o) => {
        o.castShadow = false;
      });
  }
  const rippleMaterial = new T.MeshBasicMaterial({
    color: "#e0f3da",
    transparent: true,
    opacity: 0.47,
    depthWrite: false,
  });
  const ripples = new T.InstancedMesh(
    new T.RingGeometry(0.95, 1, 30, 1, 0.2, 4.9),
    rippleMaterial,
    MAX_LEVEL * 4,
  );
  ripples.frustumCulled = false;
  scene.add(ripples);
  const clippings = new T.InstancedMesh(
    new T.BoxGeometry(),
    new T.MeshStandardMaterial({ color: "#9dbf55" }),
    22,
  );
  clippings.frustumCulled = false;
  clippings.userData.ignorePick = true;
  scene.add(clippings);
  const marker = new T.Mesh(
    new T.RingGeometry(0.54, 0.6, 40),
    new T.MeshBasicMaterial({
      color: 0xffdf64,
      depthTest: false,
      depthWrite: false,
      transparent: true,
      opacity: 0.95,
    }),
  );
  marker.rotation.x = -Math.PI / 2;
  marker.renderOrder = 3;
  marker.visible = false;
  scene.add(marker);
  let selected: Pick | null = null;
  const markerMatrix = new T.Matrix4();
  let gathering = 0;
  let swimTime = 0;
  let dirty = true;
  const dummy = new T.Object3D(),
    fps = new RollingFps();
  let farm: Farm | undefined,
    pause = false,
    reduced = false,
    frame = 0,
    prev = 0,
    time = 0,
    report = 0;
  let heading = 0.14,
    zoom = 1;
  let aspect = 1;
  function updateCamera() {
    dirty = true;
    const view = Math.max(8.05, 10.8 / aspect) / zoom;
    Object.assign(camera, { left: -view * aspect, right: view * aspect, top: view, bottom: -view });
    camera.position.set(24 * Math.sin(heading), 22, 24 * Math.cos(heading));
    camera.lookAt(0, 1.12, 0);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }
  function resize() {
    const w = host.clientWidth,
      h = host.clientHeight;
    if (!w || !h) return;
    aspect = w / h;
    renderer.setSize(w, h, false);
    updateCamera();
  }
  function setZoom(value: number) {
    const next = clamp(value, 0.8, 1.55);
    if (next !== zoom) {
      zoom = next;
      updateCamera();
    }
  }
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  resize();
  function draw(now: number) {
    frame = requestAnimationFrame(draw);
    if (!farm || document.hidden || shouldSkipFrame(now, prev)) return;
    const dt = prev ? Math.min(0.1, (now - prev) / 1000) : 0;
    prev = now;
    if ((pause || reduced) && !dirty) return;
    dirty = false;
    if (!pause && !reduced) {
      time += dt;
      swimTime += dt * (farm.fed ? 0.52 : 0.28) * (0.25 + 0.75 * fishYield(farm.oxygen));
      gathering += ((farm.fed ? 1 : 0) - gathering) * Math.min(1, dt * 0.85);
    }
    const measured = fps.next(now);
    if (now - report > 1000) {
      report = now;
      onFps(measured);
    }
    const dark = night(farm);

    const hour = farm.time % DAY;
    const dusk =
      T.MathUtils.smoothstep(hour, DAY * 0.49, DAY * 0.65) *
      (1 - T.MathUtils.smoothstep(hour, DAY * 0.89, DAY));
    sky.intensity = 1.53 - 0.44 * dusk;
    sky.color.setRGB(0.94 - 0.55 * dusk, 0.98 - 0.38 * dusk, 1);
    lighting.update(dusk, time, farm.village.stamps, lowDawn);
    sun.intensity = 1.95 - dusk * 1.19;
    sun.color.setRGB(1 - dusk * 0.5, 0.89 - dusk * 0.32, 0.69 + dusk * 0.29);
    tintWater(time, farm.algae);
    float.visible = line.visible = casting;
    if (casting) {
      if (!pause && !reduced) castAge += dt;
      const arc = reduced ? 1 : Math.min(1, castAge / 0.52);
      const dip = !reduced && castAge > BITE_AT ? 0.095 * Math.sin((castAge - BITE_AT) * 7) ** 2 : 0;
      float.position.set(
        -1.55 + arc * 0.31,
        1.83 - arc * 1.65 + 0.7 * Math.sin(arc * Math.PI) - dip,
        1.49 - arc * 1.46,
      );
      const { x, y, z } = float.position;
      linePoints.setXYZ(1, (x - 1.55) / 2, (y + 1.83) / 2 - arc * 0.19, (z + 1.49) / 2);
      linePoints.setXYZ(2, x, y + 0.22, z);
      linePoints.needsUpdate = true;
    }
    const feedX = -3.5,
      feedZ = -1.1;
    const surfaceActivity = farm.fed > 0 || farm.oxygen < 72;
    let rippleCount = 0;
    schools.forEach(({ id, body, tail }, k) => {
      body.count = tail.count = farm!.levels[id];
      for (let j = 0; j < body.count; j++) {
        const phase = swimTime * (1 + (j % 4) * 0.05) + j * 2.4 + k * 1.53;
        const cx = Math.sin(j * 2.4 + k * 1.66) * 3.68,
          cz = Math.cos(j * 2.1 + k) * 1.37;
        const rx = 1.0 + 0.45 * (j % 3),
          rz = 0.54 + 0.16 * (j % 4);
        const x = (1 - gathering) * cx + gathering * feedX + Math.cos(phase) * rx * (1 - 0.4 * gathering);
        const z = (1 - gathering) * cz + gathering * feedZ + Math.sin(phase) * rz * (1 - 0.4 * gathering);
        const angle = Math.atan2(-rz * Math.cos(phase), -rx * Math.sin(phase));
        dummy.rotation.set(0, angle, 0);
        const size = 0.82 + (j % 4) * 0.068 + (k === 2 ? 0.11 : 0);
        const height = 0.216 + (farm!.oxygen < 72 ? (1 - fishYield(farm!.oxygen)) * 0.19 : 0);
        dummy.position.set(x, height, z);
        dummy.scale.setScalar(size);
        dummy.updateMatrix();
        body.setMatrixAt(j, dummy.matrix);
        dummy.position.set(x - 0.45 * size * Math.cos(angle), height, z + 0.45 * size * Math.sin(angle));
        dummy.rotation.y += 0.33 * Math.sin(time * 6 + j);
        dummy.updateMatrix();
        tail.setMatrixAt(j, dummy.matrix);
        if (surfaceActivity) {
          dummy.position.set(x + 0.36 * Math.cos(angle), 0.169, z - 0.36 * Math.sin(angle));
          dummy.rotation.set(-Math.PI / 2, 0, phase);
          dummy.scale.setScalar(0.08 + ((time * 0.62 + phase / tau) % 1) * 0.38);
          dummy.updateMatrix();
          ripples.setMatrixAt(rippleCount++, dummy.matrix);
        }
      }
      body.instanceMatrix.needsUpdate = tail.instanceMatrix.needsUpdate = true;
    });
    ripples.count = rippleCount;
    ripples.instanceMatrix.needsUpdate = true;
    clippings.visible = farm.fed > 0;
    if (clippings.visible) {
      for (let i = 0; i < 22; i++) {
        dummy.position.set(
          feedX + Math.cos(i * 2.4) * (i % 7) * 0.17,
          0.179,
          feedZ + Math.sin(i * 2.4) * (i % 7) * 0.14,
        );
        dummy.rotation.set(0, i + time * 0.14, 0);
        dummy.scale.set(0.18, 0.023, 0.045);
        dummy.updateMatrix();
        clippings.setMatrixAt(i, dummy.matrix);
      }
      clippings.instanceMatrix.needsUpdate = true;
    }
    ducks.forEach((duck, i) => {
      duck.visible = i < farm!.levels.ducks;
      const a = time * 0.23 + i * 2.2;
      duck.position.set(3.05 + Math.cos(a) * (1 + i * 0.15), 0.17, Math.sin(a) * 0.75 - i * 0.23);
      duck.rotation.y = Math.atan2(-0.75 * Math.cos(a), -(1 + i * 0.15) * Math.sin(a));
    });
    wheel.visible = Boolean(farm.levels.wheel);
    if (wheelRunning(farm, dark)) wheel.rotation.x += pause || reduced ? 0 : dt * 1.8;
    porter.visible = deliveryTime < 4;
    if (porter.visible) {
      const progress = deliveryTime / 4;
      porter.position.set(4.85 - progress * 10.35, 0.075 + Math.abs(Math.sin(progress * 30)) * 0.038, 5.47);
      porter.rotation.y = -Math.PI / 2;
      if (!pause && !reduced) deliveryTime += dt;
    }
    marker.visible = selected !== null;
    if (selected) {
      if (selected.fish && selected.instance !== undefined)
        instancePosition(selected.fish, selected.instance, marker.position, markerMatrix);
      else marker.position.copy(selected.point);
      marker.position.y += 0.07;
    }
    renderer.render(scene, camera);
  }
  frame = requestAnimationFrame(draw);
  let drag: { id: number; x: number; y: number; start: number; moved: boolean } | null = null;
  const canvas = renderer.domElement;
  let pressed: ReturnType<typeof pickFarm> = null;
  const down = (e: PointerEvent) => {
    if (pause || e.button !== 0 || drag) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, start: heading, moved: false };
    const rect = canvas.getBoundingClientRect();
    pressed = pickFarm(
      scene,
      camera,
      schools,
      shallows,
      (e.clientX - rect.left) / rect.width,
      (e.clientY - rect.top) / rect.height,
      rect.width,
      rect.height,
      e.pointerType === "touch",
    );
    canvas.setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent) => {
    if (pause || !drag || drag.id !== e.pointerId) return;
    const dx = e.clientX - drag.x;
    if (Math.hypot(dx, e.clientY - drag.y) > 6) drag.moved = true;
    if (drag.moved) {
      heading = drag.start - dx * 0.009;
      updateCamera();
    }
  };
  const up = (e: PointerEvent) => {
    if (drag?.id !== e.pointerId) return;
    if (!drag.moved && !pause && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) <= 6) {
      const rect = canvas.getBoundingClientRect();
      selected = pressed === "water" ? null : pressed;
      dirty = true;
      onSelect(
        selected
          ? {
              id: selected.id,
              x: (e.clientX - rect.left) / rect.width,
              y: (e.clientY - rect.top) / rect.height,
            }
          : null,
      );
      if (pressed === "water") onFeed();
    }
    drag = null;
  };
  const cancel = () => {
    drag = null;
  };
  const wheelZoom = (e: WheelEvent) => {
    if (pause || e.deltaY === 0) return;
    e.preventDefault();
    const unit =
      e.deltaMode === WheelEvent.DOM_DELTA_LINE
        ? 16
        : e.deltaMode === WheelEvent.DOM_DELTA_PAGE
          ? canvas.clientHeight
          : 1;
    setZoom(zoom * Math.exp(-e.deltaY * unit * 0.0015));
  };

  // Handle a two-finger zoom while retaining one-finger vertical page scrolling.
  let pinch: { distance: number; zoom: number } | null = null;
  const touchDistance = (touches: TouchList) =>
    Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY);
  const touchChange = (e: TouchEvent) => {
    pinch = null;
    if (e.touches.length > 1) drag = null;
    if (pause || e.touches.length !== 2) return;
    e.preventDefault();
    const distance = touchDistance(e.touches);
    if (distance > 0) pinch = { distance, zoom };
  };
  const pinchZoom = (e: TouchEvent) => {
    if (pause || !pinch || e.touches.length !== 2) return;
    e.preventDefault();
    setZoom((pinch.zoom * touchDistance(e.touches)) / pinch.distance);
  };
  canvas.addEventListener("wheel", wheelZoom, { passive: false });
  canvas.addEventListener("touchstart", touchChange, { passive: false });
  canvas.addEventListener("touchmove", pinchZoom, { passive: false });
  canvas.addEventListener("touchend", touchChange);
  canvas.addEventListener("touchcancel", touchChange);
  canvas.addEventListener("pointerdown", down);
  canvas.addEventListener("pointermove", move);
  canvas.addEventListener("pointerup", up);
  canvas.addEventListener("lostpointercapture", cancel);
  return {
    clearPick() {
      selected = null;
      dirty = true;
    },
    sync(next: Farm, paused: boolean, motion: boolean, fishing: boolean, lowDawnExpected: boolean) {
      dirty = true;
      lowDawn = lowDawnExpected;
      if (farm && farm.seasons === next.seasons && farm.harvest > next.harvest) deliveryTime = 0;
      if (motion) deliveryTime = 4;
      // Reserve the last piece for a completed order.
      produce.count = Math.min(12, Math.floor((12 * next.harvest) / orderSize(next)));
      if (fishing && !casting) castAge = 0;
      casting = fishing;
      festival.forEach((group, i) => {
        group.visible = next.village.stamps >= landmarks[i].stamps;
      });
      if (farm?.levels !== next.levels || farm?.village.stamps !== next.village.stamps)
        renderer.shadowMap.needsUpdate = true;
      farm = next;
      pause = paused;
      reduced = motion;
      for (const id of Object.keys(upgrades) as Station[]) upgrades[id]!.visible = Boolean(next.levels[id]);
    },
    dispose() {
      cancelAnimationFrame(frame);
      observer.disconnect();
      canvas.removeEventListener("wheel", wheelZoom);
      canvas.removeEventListener("touchstart", touchChange);
      canvas.removeEventListener("touchmove", pinchZoom);
      canvas.removeEventListener("touchend", touchChange);
      canvas.removeEventListener("touchcancel", touchChange);
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", up);
      canvas.removeEventListener("lostpointercapture", cancel);
      const geometries = new Set<T.BufferGeometry>(),
        materials = new Set<T.Material>();
      scene.traverse((obj) => {
        if (obj instanceof T.InstancedMesh) obj.dispose();
        if (obj instanceof T.Mesh) {
          geometries.add(obj.geometry);
          materials.add(obj.material);
        }
      });
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      lighting.dispose();
      grassMap.dispose();
      lineGeometry.dispose();
      lineMaterial.dispose();
      sun.shadow.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
