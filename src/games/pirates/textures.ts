import { CanvasTexture, SRGBColorSpace } from "three";

// These requests start on the captain screen. Gameplay must also work if a
// player sets sail immediately, or if an individual image never arrives.
export const textures = {
  coast: "/pirates/coast.webp",
  sky: "/pirates/monsoon.webp",
  walls: "/pirates/facades.webp",
  palms: "/pirates/palm.webp",
  surfaces: "/pirates/surface.webp",
  clothes: "/pirates/weaves.webp",
};

export function imageSource(url: string, ready: (image: HTMLImageElement) => void) {
  const image = new Image();
  image.onload = () => ready(image);
  image.src = url;
  return () => {
    image.onload = null;
  };
}

// Lightweight versions of the same UV layouts, generated once per scene.
// Keeping a colour map bound avoids shader recompilation after the download.
export function previewMap(kind: "sky" | "walls" | "palms") {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const pen = c.getContext("2d")!;
  if (kind === "sky") {
    const sky = pen.createLinearGradient(0, 0, 0, 128);
    sky.addColorStop(0, "#326390");
    sky.addColorStop(0.6, "#7ca6c6");
    sky.addColorStop(1, "#ffe1b0");
    pen.fillStyle = sky;
    pen.fillRect(0, 0, 128, 128);
  } else if (kind === "walls") {
    pen.fillStyle = "#eedfc7";
    pen.fillRect(0, 0, 128, 128);
    for (let y = 0; y < 6; y++)
      for (let x = 0; x < 8; x++) {
        pen.fillStyle = y % 3 === 2 ? "#645045" : "#286269";
        pen.fillRect(4 + x * 16, 5 + y * 21, 8, 12);
        pen.fillStyle = "#e2b88a";
        pen.fillRect(3 + x * 16, 17 + y * 21, 10, 1.5);
      }
  } else {
    pen.strokeStyle = "#486929";
    pen.lineWidth = 3;
    pen.beginPath();
    pen.moveTo(0, 64);
    pen.lineTo(128, 64);
    for (let x = 1; x < 123; x += 4) {
      const width = 56 * Math.sin((x / 123) * Math.PI);
      for (const side of [-1, 1]) {
        pen.moveTo(x, 64);
        pen.lineTo(x + 18, 64 + side * width);
      }
    }
    pen.stroke();
  }
  const map = new CanvasTexture(c);
  map.colorSpace = SRGBColorSpace;
  return map;
}
