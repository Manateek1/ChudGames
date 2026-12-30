import { afterEach, expect, it, vi } from "vitest";
import { atmosphere } from "./atmosphere";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function delayedSky() {
  const img = document.createElement("img");
  img.width = 1024;
  img.height = 512;
  vi.stubGlobal(
    "Image",
    class {
      constructor() {
        return img;
      }
    },
  );
  const context = {
    createLinearGradient: () => ({ addColorStop: vi.fn() }),
    fillRect: vi.fn(),
    drawImage: vi.fn(),
  };
  const getContext = (() => context) as unknown as HTMLCanvasElement["getContext"];
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(getContext);
  const { dome, uniforms, disposeSky } = atmosphere();
  const preview = uniforms.sky.value;
  const dispose = vi.spyOn(preview, "dispose");
  dome.geometry.dispose();
  dome.material.dispose();
  return { img, uniforms, disposeSky, preview, dispose };
}

it("keeps a drawable sky while offline and drops late callbacks on quit", () => {
  const { img, uniforms, disposeSky, preview, dispose } = delayedSky();
  img.dispatchEvent(new Event("error"));
  expect(preview.image.width).toBeGreaterThan(0);
  expect(uniforms.sky.value).toBe(preview);
  disposeSky();
  expect(img.onload).toBeNull();
  img.dispatchEvent(new Event("load"));
  expect(uniforms.sky.value).toBe(preview);
  expect(dispose).toHaveBeenCalledTimes(1);
});

it("replaces the preview in the shared water and sky uniform when the panorama arrives", () => {
  const { img, uniforms, disposeSky, preview, dispose } = delayedSky();
  const sky = uniforms.sky;
  img.dispatchEvent(new Event("load"));
  expect(sky.value).not.toBe(preview);
  expect(sky.value.image.width).toBe(img.width);
  expect(dispose).toHaveBeenCalledTimes(1);
  const close = vi.spyOn(sky.value, "dispose");
  disposeSky();
  expect(close).toHaveBeenCalledTimes(1);
});
