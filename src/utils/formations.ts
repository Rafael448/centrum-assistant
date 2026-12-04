import { FormationType } from '../types/particle';

export interface FormationPoint {
  /** Normalized offset from center (-1 to 1) */
  nx: number;
  ny: number;
  nz: number;
  /** Relative radial distance from center (0 to 1) for color grading */
  radial: number;
}

/**
 * Generates normalized centered 3D coordinates for each particle formation.
 * Every formation is strictly centered around (0, 0, 0).
 */
export function generateFormation(type: FormationType, count: number): FormationPoint[] {
  const points: FormationPoint[] = new Array(count);

  if (type === 'sphere') {
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < count; i++) {
      // Distribute across multiple shells + dense core for luminous depth
      const t = (i + 0.5) / count;
      const shellMix = i % 5 === 0 ? 0.42 + (i % 7) * 0.06 : 0.72 + ((i * 17) % 100) / 360;
      const y = 1 - 2 * t;
      const radiusAtY = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = goldenAngle * i;

      const nx = Math.cos(theta) * radiusAtY * shellMix;
      const ny = y * shellMix;
      const nz = Math.sin(theta) * radiusAtY * shellMix;
      const radial = Math.min(1, Math.hypot(nx, ny, nz));

      points[i] = { nx, ny, nz, radial };
    }
    return points;
  }

  if (type === 'ring') {
    const majorRadius = 0.68;
    const minorRadius = 0.24;
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));

    for (let i = 0; i < count; i++) {
      // 15% of particles form a delicate central focal core, 85% form the torus ring
      if (i < count * 0.14) {
        const u = (i + 0.5) / (count * 0.14);
        const y = 1 - 2 * u;
        const r = Math.sqrt(Math.max(0, 1 - y * y)) * 0.18;
        const theta = goldenAngle * i;
        points[i] = {
          nx: Math.cos(theta) * r,
          ny: y * 0.18,
          nz: Math.sin(theta) * r,
          radial: 0.15,
        };
      } else {
        const idx = i - Math.floor(count * 0.14);
        const totalRing = Math.max(1, count - Math.floor(count * 0.14));
        const u = (idx / totalRing) * Math.PI * 2;
        const v = ((idx * 137.508) % 360) * (Math.PI / 180);
        const tubeDist = minorRadius * (0.45 + 0.55 * (((idx * 29) % 100) / 100));

        const nx = (majorRadius + tubeDist * Math.cos(v)) * Math.cos(u);
        const ny = (majorRadius + tubeDist * Math.cos(v)) * Math.sin(u);
        const nz = tubeDist * Math.sin(v);
        const radial = Math.min(1, Math.hypot(nx, ny) / (majorRadius + minorRadius));

        points[i] = { nx, ny, nz, radial };
      }
    }
    return points;
  }

  if (type === 'spiral') {
    const arms = 3;
    for (let i = 0; i < count; i++) {
      const progress = i / count;
      const armIndex = i % arms;
      const radius = Math.pow(progress, 0.72) * 0.96;
      const spinAngle = radius * 5.2 + (armIndex * Math.PI * 2) / arms;
      // Deterministic organic spread around each arm
      const jitterSeed = Math.sin(i * 12.9898) * 43758.5453;
      const jitterFrac = jitterSeed - Math.floor(jitterSeed);
      const angleOffset = (jitterFrac - 0.5) * (0.48 - radius * 0.18);
      const angle = spinAngle + angleOffset;

      const nx = Math.cos(angle) * radius;
      const ny = Math.sin(angle) * radius;
      const nz = (jitterFrac - 0.5) * 0.25 * (1 - radius * 0.6);

      points[i] = {
        nx,
        ny,
        nz,
        radial: Math.min(1, radius),
      };
    }
    return points;
  }

  // 'lattice': centered rotated geometric grid
  const side = Math.ceil(Math.sqrt(count));
  const span = 1.48;
  const half = span / 2;
  const rot = Math.PI / 4;
  const cosR = Math.cos(rot);
  const sinR = Math.sin(rot);

  for (let i = 0; i < count; i++) {
    const row = Math.floor(i / side);
    const col = i % side;
    const gx = side > 1 ? (col / (side - 1)) * span - half : 0;
    const gy = side > 1 ? (row / (side - 1)) * span - half : 0;

    // Circular mask falloff so the centered diamond feels sculptural
    const nx = (gx * cosR - gy * sinR) * 0.74;
    const ny = (gx * sinR + gy * cosR) * 0.74;
    const dist = Math.hypot(nx, ny);
    const nz = Math.cos(dist * 3.4) * 0.16;

    points[i] = {
      nx,
      ny,
      nz,
      radial: Math.min(1, dist),
    };
  }

  return points;
}
