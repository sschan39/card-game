import { animationLibrary, type AnimationPalette } from '../../../../config/animations';
import { clamp, playCanvasEffect, type Point } from './canvas-effect';
import { fireTexture } from './fire-texture';

const circle = 2 * Math.PI;
const whiteHot = '#fff7db';
const chargeEnd = 0.29;
const falloff = (time: number, power = 2) => (1 - clamp(time)) ** power;
const easeOut = (time: number, power = 3) => 1 - falloff(time, power);

function randomSequence(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function light(context: CanvasRenderingContext2D, point: Point, radius: number, color: string, alpha: number) {
  const { x, y } = point;
  const gradient = context.createRadialGradient(x, y, 0, x, y, radius);
  gradient.addColorStop(0, color);
  gradient.addColorStop(0.32, color + '70');
  gradient.addColorStop(1, color + '00');
  context.globalAlpha = clamp(alpha);
  context.fillStyle = gradient;
  context.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}

function circleArc(context: CanvasRenderingContext2D, point: Point, radius: number, rotation: number,
  start: number, end: number, color: string, alpha: number, width: number, flatten = 1) {
  context.globalAlpha = clamp(alpha);
  context.lineWidth = width;
  context.strokeStyle = color;
  context.beginPath();
  context.ellipse(point.x, point.y, radius, radius * flatten, rotation, start, end);
  context.stroke();
}

function filament(context: CanvasRenderingContext2D, from: Point, to: Point, color: string, alpha: number, width: number) {
  context.globalAlpha = clamp(alpha);
  context.lineWidth = width;
  context.strokeStyle = color;
  context.beginPath();
  context.moveTo(from.x, from.y);
  context.lineTo(to.x, to.y);
  context.stroke();
}

function polar(point: Point, radius: number, angle: number): Point {
  return { x: point.x + Math.cos(angle) * radius, y: point.y + Math.sin(angle) * radius };
}

function flame(context: CanvasRenderingContext2D, texture: HTMLCanvasElement, position: Point,
  radius: number, angle: number, alpha: number, stretch = 1) {
  context.save();
  context.translate(position.x, position.y);
  context.rotate(angle);
  context.globalAlpha = clamp(alpha);
  context.drawImage(texture, -radius * stretch, -radius, radius * stretch * 2, radius * 2);
  context.restore();
}

function star(context: CanvasRenderingContext2D, point: Point, radius: number, angle: number, alpha: number) {
  for (const arm of [angle, angle + Math.PI / 2]) {
    const length = arm === angle ? radius : radius * 0.42;
    const start = polar(point, length, arm);
    const end = polar(point, -length, arm);
    const gradient = context.createLinearGradient(start.x, start.y, end.x, end.y);
    gradient.addColorStop(0, whiteHot + '00');
    gradient.addColorStop(0.5, whiteHot);
    gradient.addColorStop(1, whiteHot + '00');
    context.strokeStyle = gradient;
    context.lineWidth = 1.2;
    context.globalAlpha = clamp(alpha);
    context.beginPath();
    context.moveTo(start.x, start.y);
    context.lineTo(end.x, end.y);
    context.stroke();
  }
}

function core(context: CanvasRenderingContext2D, point: Point, size: number,
  colors: { glow: string; core: string }, time: number) {
  light(context, point, size * 4.4, colors.glow, 0.43);
  light(context, point, size * 1.95, colors.glow, 0.9);
  light(context, point, size * 0.98, colors.core, 0.91);
  light(context, polar(point, size * 0.14, -1.1), size * 0.55, whiteHot, 0.93);
  context.lineCap = 'round';
  for (let strand = 0; strand < 5; strand++) {
    const turn = strand * circle / 5 - time * 11;
    context.beginPath();
    for (let i = 0; i <= 19; i++) {
      const angle = turn + i * 0.12;
      const radius = size * (0.67 + 0.18 * Math.sin(angle * 4 + time * 21) + 0.22 * i / 19);
      const edge = polar(point, radius, angle);
      if (i === 0) context.moveTo(edge.x, edge.y);
      else context.lineTo(edge.x, edge.y);
    }
    context.globalAlpha = 0.48;
    context.strokeStyle = strand % 2 ? colors.glow : colors.core;
    context.lineWidth = Math.max(0.65, size * 0.07);
    context.stroke();
  }
}

/** Pulls scattered heat into a core, then releases it on a curved, accelerating path. */
export function playSolarComet(layer: HTMLElement, start: Point, end: Point, scale: number,
  palette: AnimationPalette, delay: number, duration: number) {
  const colors = animationLibrary.palettes[palette];
  const texture = fireTexture(palette);
  const distance = Math.hypot(end.x - start.x, end.y - start.y);
  const angle = Math.atan2(end.y - start.y, end.x - start.x);
  const bend = Math.min(distance * 0.23, 120 * scale);
  const side = end.x < start.x ? 1 : -1;
  const normal = { x: Math.sin(angle) * side, y: -Math.cos(angle) * side };
  // Keep the apex below the very top edge when the spell targets a life seal.
  if (normal.y > 0 && start.y > end.y + 110) {
    normal.x *= -1;
    normal.y *= -1;
  }
  const path = (time: number, offset = 0): Point => {
    const progress = clamp((time - chargeEnd) / (1 - chargeEnd));
    const travel = 0.12 * progress + 0.88 * progress ** 1.58;
    const arc = Math.sin(Math.PI * travel) * bend + offset;
    return { x: start.x + (end.x - start.x) * travel + normal.x * arc,
      y: start.y + (end.y - start.y) * travel + normal.y * arc };
  };
  const random = randomSequence(324098);
  const sparks = Array.from({ length: 48 }, () => ({
    lag: random() * 0.31, angle: random() * circle, speed: 30 + random() * 70, size: 0.55 + random() * 1.9,
  }));
  return playCanvasEffect(layer, [start, end, path(0.72)], 150 * scale, 'solar-comet', delay, duration, (context, time) => {
    const position = path(time);
    const charge = easeOut(time / chargeEnd, 1.7);
    const launched = clamp((time - chargeEnd) * 20);
    context.globalCompositeOperation = 'lighter';
    context.lineCap = 'round';

    if (launched < 1) {
      const pull = 1 - clamp(time / chargeEnd);
      const orbit = (26 + 42 * pull) * scale;
      for (let ring = 0; ring < 3; ring++) {
        const turn = ring * circle / 3 + time * 11;
        circleArc(context, start, orbit * (0.63 + ring * 0.14), angle + 0.3, turn, turn + 1.4,
          ring ? colors.glow : colors.core, (1 - launched) * 0.56 * charge, scale, 0.48 + ring * 0.17);
      }
      for (const spark of sparks.slice(0, 22)) {
        const radius = (13 + spark.speed * pull ** 1.35) * scale;
        const phase = spark.angle + time * 14;
        const point = polar(start, radius, phase);
        filament(context, polar(start, radius + (5 + spark.size * 3) * scale, phase + 0.16), point,
          colors.core, charge * (1 - launched) * 0.76, spark.size * scale);
      }
    }

    if (time > chargeEnd) {
      const wake = 0.26 * launched;
      for (let i = 12; i >= 0; i--) {
        const age = i / 12;
        const drift = Math.sin(i * 2.63 + time * 22) * age * 22 * scale;
        const tip = path(time - wake * age, drift);
        const tail = path(time - wake * age - 0.019, drift);
        const tangent = Math.atan2(tip.y - tail.y, tip.x - tail.x);
        flame(context, texture, tip, (13 + 18 * age) * scale, tangent - i * 0.19,
          launched * falloff(age, 1.26) * 0.57, 1.62);
      }
      // Paint the ribbon from its diffuse outside to the narrow hot spine.
      for (const [width, alpha, color] of [[18, 0.13, colors.glow], [7, 0.30, colors.glow], [2.3, 0.77, colors.core]] as const) {
        for (let lane = -1; lane <= 1; lane++) {
          for (let i = 1; i <= 24; i++) {
            const age = i / 24;
            const wave = (step: number) => lane * Math.sin(step * 12 - time * 19) * 25 * step * scale;
            const tip = path(time - wake * age, wave(age));
            const previous = path(time - wake * (age - 1 / 24), wave(age - 1 / 24));
            filament(context, previous, tip, color, alpha * falloff(age, 1.45) * launched / (lane ? 2 : 1),
              Math.max(0.55, width * scale * (1 - age * 0.82)));
          }
        }
      }
      for (const spark of sparks) {
        const emit = time - spark.lag;
        if (emit < chargeEnd) continue;
        const point = path(emit);
        const age = spark.lag / 0.31;
        const head = polar(point, age * spark.speed * scale, spark.angle + angle);
        const tail = polar(point, Math.max(0, age - 0.11) * spark.speed * scale, spark.angle + angle);
        filament(context, tail, head, spark.size < 1.3 ? colors.glow : colors.core,
          falloff(age, 1.7) * launched, spark.size * scale);
      }
    }

    const size = Math.max(0.4, (14.5 * charge + 3.5 * launched) * scale);
    flame(context, texture, position, size * 2.65, angle + time * 8, charge * 0.83);
    core(context, position, size, colors, time);
    star(context, position, 46 * scale * charge, angle, 0.58 * charge);
  });
}

/** A directional blast resolves into sparks, backlit smoke and a cooling fracture. */
export function playSolarImpact(layer: HTMLElement, point: Point, approach: number, scale: number,
  palette: AnimationPalette, delay: number, duration: number) {
  const colors = animationLibrary.palettes[palette];
  const texture = fireTexture(palette);
  const random = randomSequence(69107);
  const debris = Array.from({ length: 86 }, (_, index) => ({
    angle: index < 49 ? approach + (random() - 0.5) * 2.5 : random() * circle,
    reach: (42 + random() ** 0.67 * 161) * scale,
    life: 0.25 + random() * 0.68, size: (0.55 + random() ** 2 * 2.8) * scale,
    bend: (random() - 0.5) * 0.72,
  }));
  const clouds = Array.from({ length: 28 }, () => ({
    angle: random() * circle, reach: (22 + random() * 56) * scale, radius: (12 + random() * 27) * scale,
    lift: (19 + random() * 42) * scale, delay: random() * 0.17,
  }));
  const plumes = Array.from({ length: 12 }, (_, index) => ({
    angle: index < 8 ? approach + (random() - 0.5) * 2.5 : random() * circle,
    reach: (18 + random() * 68) * scale,
    size: (21 + random() * 26) * scale,
    spin: (random() - 0.5) * 2.8,
    delay: random() * 0.075,
  }));
  const fissures = Array.from({ length: 9 }, (_, index) => {
    const angle = approach + circle * index / 9 + (random() - 0.5) * 0.5;
    const reach = (34 + random() * 42) * scale;
    return [point, polar(point, 0.28 * reach, angle - 0.16),
      polar(point, 0.5 * reach, angle + 0.21), polar(point, 0.72 * reach, angle + 0.04), polar(point, reach, angle + 0.2)];
  });
  return playCanvasEffect(layer, [point], 225 * scale, 'solar-impact', delay, duration, (context, time) => {
    const pressure = easeOut(time / 0.62, 2.2);
    const flash = falloff(time / 0.19, 2.5);
    const haze = Math.sin(Math.PI * clamp((time - 0.025) / 0.975)) ** 1.2;

    for (const cloud of clouds) {
      const age = clamp((time - cloud.delay) / (1 - cloud.delay));
      if (!age) continue;
      const position = polar(point, cloud.reach * easeOut(age, 2.4), cloud.angle + age * 0.42);
      position.y -= cloud.lift * age;
      const size = cloud.radius * (0.52 + 1.24 * age);
      light(context, position, size * 1.33, '#120d0c', haze * 0.32);
      light(context, polar(position, size * 0.27, 1.05), size, colors.glow, haze * falloff(age, 2.8) * 0.17);
    }

    context.globalCompositeOperation = 'lighter';
    context.lineCap = 'round';
    for (const plume of plumes) {
      const age = (time - plume.delay) / 0.54;
      if (age <= 0 || age >= 1) continue;
      const roll = easeOut(age, 2.7);
      const position = polar(point, plume.reach * roll, plume.angle + plume.spin * age * 0.28);
      position.y -= (age * 24) * scale;
      flame(context, texture, position, plume.size * (0.43 + roll * 1.05),
        plume.angle + plume.spin * age, easeOut(age * 8) * falloff(age, 2.2) * 0.68, 1.38);
    }
    light(context, point, (46 + 99 * pressure) * scale, colors.glow, flash * 0.82 + haze * 0.14);
    light(context, point, (23 + 42 * pressure) * scale, colors.core, flash * 0.91);
    light(context, point, (13 + 18 * pressure) * scale, whiteHot, flash * 0.88);
    star(context, point, (60 + 49 * pressure) * scale, approach, flash * 0.92);

    for (let ring = 0; ring < 2; ring++) {
      const age = clamp((time - ring * 0.08) / 0.56);
      if (!age || age === 1) continue;
      const radius = (18 + easeOut(age, 2.1) * (127 - 28 * ring)) * scale;
      const alpha = falloff(age, 1.55) * (ring ? 0.66 : 0.92);
      circleArc(context, point, radius, approach, 0, circle, colors.glow, alpha * 0.24, 10 * scale, 0.72);
      circleArc(context, point, radius, approach, -0.84, 2.58, colors.core, alpha, 1.6 * scale, 0.72);
      circleArc(context, point, radius, approach, 2.81, 4.77, colors.glow, alpha * 0.79, 1.2 * scale, 0.72);
    }

    const cracked = easeOut(time / 0.16, 2);
    const cooling = falloff((time - 0.34) / 0.66, 2);
    for (const crack of fissures) {
      for (let i = 1; i < crack.length; i++) {
        const segment = clamp(cracked * (crack.length - 1) - i + 1);
        if (!segment) continue;
        const from = crack[i - 1], to = crack[i];
        const tip = { x: from.x + (to.x - from.x) * segment, y: from.y + (to.y - from.y) * segment };
        filament(context, from, tip, colors.glow, cooling * 0.24, (4 - i * 0.64) * scale);
        filament(context, from, tip, colors.core, cooling * (0.65 - i * 0.09), (1.55 - i * 0.24) * scale);
      }
    }

    for (const spark of debris) {
      const age = time / spark.life;
      if (age >= 1) continue;
      const position = (t: number) => {
        const head = polar(point, spark.reach * easeOut(t, 2.6), spark.angle + spark.bend * t);
        head.y += 39 * scale * t ** 2;
        return head;
      };
      const tip = position(age);
      const tail = position(Math.max(0, age - 0.049 - 0.035 * falloff(age)));
      const alpha = falloff(age, 1.64);
      filament(context, tail, tip, colors.glow, alpha * 0.34, spark.size * 2.6);
      filament(context, tail, tip, age < 0.54 ? colors.core : colors.glow, alpha, spark.size);
      if (spark.size > 1.7 * scale) light(context, tip, spark.size * 3.6, colors.glow, alpha * 0.58);
    }
  });
}
