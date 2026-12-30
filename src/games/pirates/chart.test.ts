import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { MapView } from "./Chart";
import { start } from "./empire";
import { Voyage } from "./simulation";
import { textures } from "./textures";
import { home, limits, ships } from "./world";

function render(v: Voyage, mini: boolean) {
  const node = document.createElement("div");
  node.innerHTML = renderToStaticMarkup(createElement(MapView, { game: { v, track: vi.fn() }, mini }));
  return node;
}

it("uses the same north-up aerial bounds on the moving minimap and waypoint chart", () => {
  const v = new Voyage(start("Captain", 0));
  for (const mini of [true, false]) {
    const map = render(v, mini);
    const image = map.querySelector("image")!;
    expect(image.getAttribute("href")).toBe(textures.coast);
    const x = Number(image.getAttribute("x"));
    const z = Number(image.getAttribute("y"));
    expect(x).toBe(limits.left);
    expect(z).toBe(limits.top);
    expect(x + Number(image.getAttribute("width"))).toBe(limits.right);
    expect(z + Number(image.getAttribute("height"))).toBe(limits.bottom);
  }
});

it("draws a nearby hull even if its center is beyond the dial and removes it during respawn", () => {
  const v = new Voyage(start("Captain", 0));
  const ship = v.s.ships[0];
  const selector = `[aria-label="${ships[0].name}"]`;
  expect(render(v, true).querySelector(selector)).toBeNull();
  expect(render(v, false).querySelector(selector)).not.toBeNull();
  ship.x = v.s.player.x + 60;
  ship.z = v.s.player.z;
  expect(render(v, true).querySelector(selector)).not.toBeNull();
  ship.respawn = 10;
  expect(render(v, true).querySelector(selector)).toBeNull();
  expect(render(v, false).querySelector(selector)).toBeNull();
});

it("keeps a selected place with its pin until the edge arrow takes over", () => {
  const v = new Voyage(start("Captain", 0));
  v.chosen = 0;
  const selector = `[aria-label="${home.name}"]`;
  v.s.player.x = home.x + 5;
  expect(render(v, true).querySelector(selector)).not.toBeNull();
  v.s.player.x = home.x + 42;
  expect(render(v, true).querySelector(selector)).toBeNull();
  expect(render(v, false).querySelector(selector)).not.toBeNull();
});
