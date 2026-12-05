import { animationLibrary, type AnimationPalette } from '../../../../config/animations';
import { clamp } from './canvas-effect';

const textures = new Map<AnimationPalette, HTMLCanvasElement>();
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (t: number) => t * t * (3 - 2 * t);

function noise(x: number, y: number) {
  const hash = (u: number, v: number) => {
    const n = Math.imul(u, 1597334677) ^ Math.imul(v, 3812015801);
    return (Math.imul(n ^ (n >>> 16), 2246822519) >>> 0) / 4294967296;
  };
  const u = Math.floor(x), v = Math.floor(y);
  const sx = smooth(x - u), sy = smooth(y - v);
  return mix(mix(hash(u, v), hash(u + 1, v), sx), mix(hash(u, v + 1), hash(u + 1, v + 1), sx), sy);
}

const rgb = (color: string) => [1, 3, 5].map(start => Number.parseInt(color.slice(start, start + 2), 16));

/** Generate the same soft, irregular flame sprite once for each palette. */
export function fireTexture(palette: AnimationPalette) {
  const previous = textures.get(palette);
  if (previous) return previous;
  const size = 96;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d');
  if (!context) return canvas;
  const sprite = context.createImageData(size, size);
  const { core, glow } = animationLibrary.palettes[palette];
  const low = rgb(glow), high = rgb(core);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size;
      const curl = noise(7 * u + 13, 7 * v + 15);
      const broad = noise(5 * u + curl * 1.9, 5 * v + curl);
      const fine = noise(15 * u + 4.3, 15 * v + 0.3);
      const closeness = 1 - Math.hypot(2.15 * u - 1.075, 2.15 * v - 1.075);
      const density = clamp(closeness * 1.37
        + (broad - 0.5) * 1.06 + (fine - 0.5) * 0.34 - 0.29);
      const heat = smooth(clamp((density - 0.17) * 1.54));
      const alpha = Math.pow(density, 1.55) * clamp(closeness * 6);
      const offset = (y * size + x) * 4;
      for (let channel = 0; channel < 3; channel++) {
        sprite.data[offset + channel] = mix(low[channel] * (0.56 + 0.44 * broad), high[channel], heat);
      }
      sprite.data[offset + 3] = alpha * 255;
    }
  }
  context.putImageData(sprite, 0, 0);
  textures.set(palette, canvas);
  return canvas;
}
