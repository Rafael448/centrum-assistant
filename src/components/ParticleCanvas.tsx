import React, { useEffect, useRef } from 'react';
import { PALETTES, SimulationConfig, VoiceSignal } from '../types/particle';
import { VoiceState } from '../hooks/useCentrumVoice';
import { generateFormation } from '../utils/formations';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  nx: number;
  ny: number;
  nz: number;
  radial: number;
  baseSize: number;
  phase: number;
  spinAngle: number;
  spinSpeed: number;
  localAngle: number;
  localSpeed: number;
  localRadius: number;
}

interface DistantStar {
  xNorm: number;
  yNorm: number;
  depth: number;
  size: number;
  baseAlpha: number;
  twinklePhase: number;
  twinkleSpeed: number;
  tint: string;
}

interface DustMote {
  x: number;
  y: number;
  depth: number;
  size: number;
  alpha: number;
  vx: number;
  vy: number;
  phase: number;
  tint: string;
}

interface OrbitalStreamMote {
  angle: number;
  radiusRatio: number;
  angularSpeed: number;
  size: number;
  alpha: number;
  phase: number;
  radialOsc: number;
}

interface EnergyRipple {
  radius: number;
  maxRadius: number;
  alpha: number;
  speed: number;
  lineWidth: number;
}

interface ParticleCanvasProps {
  config: SimulationConfig;
  scatterTrigger: number;
  voiceSignalRef?: React.RefObject<VoiceSignal>;
  voiceState?: VoiceState;
  isThinking?: boolean;
}

function createParticleMeta(index: number) {
  const seedA = Math.sin(index * 12.9898 + 1.23) * 43758.5453;
  const randA = seedA - Math.floor(seedA);
  const seedB = Math.sin(index * 78.233 + 4.56) * 43758.5453;
  const randB = seedB - Math.floor(seedB);
  const seedC = Math.sin(index * 39.425 + 7.89) * 43758.5453;
  const randC = seedC - Math.floor(seedC);

  const dir = randA > 0.5 ? 1 : -1;

  return {
    baseSize: 1.15 + ((index * 37) % 100) / 70,
    phase: (index * 0.17) % (Math.PI * 2),
    spinAngle: randA * Math.PI * 2,
    spinSpeed: (0.0025 + randB * 0.0065) * dir,
    localAngle: randB * Math.PI * 2,
    localSpeed: (0.012 + randC * 0.024) * (randC > 0.5 ? 1 : -1),
    localRadius: 0.012 + randC * 0.022,
  };
}

function seededRand(seed: number): number {
  const x = Math.sin(seed * 91.3458 + 17.13) * 47453.5453;
  return x - Math.floor(x);
}

function createDistantStars(count: number): DistantStar[] {
  const tints = ['226, 232, 240', '186, 230, 253', '199, 210, 254', '241, 245, 249'];
  const stars: DistantStar[] = [];
  for (let i = 0; i < count; i++) {
    stars.push({
      xNorm: seededRand(i * 3 + 1),
      yNorm: seededRand(i * 3 + 2),
      depth: 0.1 + seededRand(i * 3 + 3) * 0.28,
      size: 0.45 + seededRand(i * 5 + 4) * 0.9,
      baseAlpha: 0.09 + seededRand(i * 7 + 5) * 0.33,
      twinklePhase: seededRand(i * 11 + 6) * Math.PI * 2,
      twinkleSpeed: 0.4 + seededRand(i * 13 + 7) * 1.4,
      tint: tints[i % tints.length],
    });
  }
  return stars;
}

function createDustMotes(count: number, width: number, height: number): DustMote[] {
  const tints = ['125, 211, 252', '148, 163, 184', '165, 180, 252', '56, 189, 248'];
  const motes: DustMote[] = [];
  for (let i = 0; i < count; i++) {
    const angle = seededRand(i * 7 + 101) * Math.PI * 2;
    const speed = 0.08 + seededRand(i * 7 + 102) * 0.22;
    motes.push({
      x: seededRand(i * 7 + 103) * width,
      y: seededRand(i * 7 + 104) * height,
      depth: 0.42 + seededRand(i * 7 + 105) * 0.58,
      size: 0.65 + seededRand(i * 7 + 106) * 1.35,
      alpha: 0.07 + seededRand(i * 7 + 107) * 0.18,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      phase: seededRand(i * 7 + 108) * Math.PI * 2,
      tint: tints[i % tints.length],
    });
  }
  return motes;
}

function createOrbitalStreams(count: number): OrbitalStreamMote[] {
  const streams: OrbitalStreamMote[] = [];
  for (let i = 0; i < count; i++) {
    const dir = i % 3 === 0 ? -1 : 1;
    streams.push({
      angle: seededRand(i * 9 + 201) * Math.PI * 2,
      radiusRatio: 1.08 + seededRand(i * 9 + 202) * 1.25,
      angularSpeed: (0.0012 + seededRand(i * 9 + 203) * 0.0028) * dir,
      size: 0.7 + seededRand(i * 9 + 204) * 1.2,
      alpha: 0.1 + seededRand(i * 9 + 205) * 0.24,
      phase: seededRand(i * 9 + 206) * Math.PI * 2,
      radialOsc: 0.04 + seededRand(i * 9 + 207) * 0.1,
    });
  }
  return streams;
}

function paintNebulaBackdrop(width: number, height: number): HTMLCanvasElement {
  const offscreen = document.createElement('canvas');
  const w = Math.max(1, Math.floor(width));
  const h = Math.max(1, Math.floor(height));
  offscreen.width = w;
  offscreen.height = h;
  const octx = offscreen.getContext('2d');
  if (!octx) return offscreen;

  // Deep pitch-black obsidian to very dark midnight navy base
  const baseGrad = octx.createRadialGradient(
    w * 0.5,
    h * 0.48,
    Math.min(w, h) * 0.05,
    w * 0.5,
    h * 0.5,
    Math.max(w, h) * 0.78
  );
  baseGrad.addColorStop(0, '#050814');
  baseGrad.addColorStop(0.45, '#03050c');
  baseGrad.addColorStop(1, '#020308');
  octx.fillStyle = baseGrad;
  octx.fillRect(0, 0, w, h);

  // Subtle low-opacity midnight navy, deep indigo, and faint cyan cosmic nebulae clouds
  const clouds = [
    { x: 0.24, y: 0.28, r: 0.48, color: '8, 22, 46', a: 0.13 },
    { x: 0.76, y: 0.26, r: 0.42, color: '14, 18, 48', a: 0.11 },
    { x: 0.68, y: 0.74, r: 0.5, color: '6, 26, 46', a: 0.1 },
    { x: 0.28, y: 0.72, r: 0.44, color: '10, 15, 38', a: 0.12 },
    { x: 0.52, y: 0.46, r: 0.36, color: '8, 44, 68', a: 0.07 },
  ];

  for (const c of clouds) {
    const gx = w * c.x;
    const gy = h * c.y;
    const gr = Math.max(w, h) * c.r;
    const grad = octx.createRadialGradient(gx, gy, 0, gx, gy, gr);
    grad.addColorStop(0, `rgba(${c.color}, ${c.a})`);
    grad.addColorStop(0.5, `rgba(${c.color}, ${(c.a * 0.32).toFixed(3)})`);
    grad.addColorStop(1, 'rgba(2, 3, 8, 0)');
    octx.fillStyle = grad;
    octx.fillRect(0, 0, w, h);
  }

  return offscreen;
}

export const ParticleCanvas: React.FC<ParticleCanvasProps> = ({
  config,
  scatterTrigger,
  voiceSignalRef,
  voiceState = 'STANDBY',
  isThinking = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const configRef = useRef<SimulationConfig>(config);
  const voiceStateRef = useRef<VoiceState>(voiceState);
  const isThinkingRef = useRef<boolean>(isThinking);
  const particlesRef = useRef<Particle[]>([]);
  const ripplesRef = useRef<EnergyRipple[]>([]);
  const lastScatterRef = useRef(scatterTrigger);
  const prevFormationRef = useRef(config.formation);
  const prevCountRef = useRef(config.particleCount);

  useEffect(() => {
    voiceStateRef.current = voiceState;
    isThinkingRef.current = isThinking;
  }, [voiceState, isThinking]);

  useEffect(() => {
    configRef.current = config;

    const canvas = canvasRef.current;
    const width = canvas ? canvas.clientWidth : window.innerWidth;
    const height = canvas ? canvas.clientHeight : window.innerHeight;
    const cx = width / 2;
    const cy = height / 2;
    const scale = Math.max(130, Math.min(340, Math.min(width, height) * 0.31));

    if (
      prevFormationRef.current !== config.formation ||
      prevCountRef.current !== config.particleCount ||
      particlesRef.current.length === 0
    ) {
      const points = generateFormation(config.formation, config.particleCount);
      const existing = particlesRef.current;
      const nextParticles: Particle[] = new Array(points.length);

      for (let i = 0; i < points.length; i++) {
        const pt = points[i];
        const prev = existing[i];
        if (prev) {
          nextParticles[i] = {
            ...prev,
            nx: pt.nx,
            ny: pt.ny,
            nz: pt.nz,
            radial: pt.radial,
          };
        } else {
          const jitterAngle = (i * 2.39996) % (Math.PI * 2);
          const spawnOffset = 18;
          const meta = createParticleMeta(i);
          nextParticles[i] = {
            x: cx + pt.nx * scale + Math.cos(jitterAngle) * spawnOffset,
            y: cy + pt.ny * scale + Math.sin(jitterAngle) * spawnOffset,
            vx: 0,
            vy: 0,
            nx: pt.nx,
            ny: pt.ny,
            nz: pt.nz,
            radial: pt.radial,
            ...meta,
          };
        }
      }

      particlesRef.current = nextParticles;
      prevFormationRef.current = config.formation;
      prevCountRef.current = config.particleCount;
    }
  }, [config]);

  useEffect(() => {
    if (scatterTrigger !== lastScatterRef.current) {
      lastScatterRef.current = scatterTrigger;
      const canvas = canvasRef.current;
      const cx = (canvas ? canvas.clientWidth : window.innerWidth) / 2;
      const cy = (canvas ? canvas.clientHeight : window.innerHeight) / 2;

      for (const p of particlesRef.current) {
        const dx = p.x - cx;
        const dy = p.y - cy;
        const dist = Math.hypot(dx, dy) || 1;
        const burst = 14 + (p.phase / (Math.PI * 2)) * 12;
        p.vx += (dx / dist) * burst + (Math.random() - 0.5) * 4;
        p.vy += (dy / dist) * burst + (Math.random() - 0.5) * 4;
      }

      ripplesRef.current.push({
        radius: 10,
        maxRadius: Math.max(cx, cy) * 0.95,
        alpha: 0.45,
        speed: 4.5,
        lineWidth: 1.25,
      });
    }
  }, [scatterTrigger]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let width = canvas.clientWidth || window.innerWidth;
    let height = canvas.clientHeight || window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const distantStars = createDistantStars(185);
    const dustMotes = createDustMotes(105, width, height);
    const orbitalMotes = createOrbitalStreams(72);
    let nebulaCanvas = paintNebulaBackdrop(width, height);

    const resize = () => {
      const prevW = width || 1;
      const prevH = height || 1;
      width = canvas.clientWidth || window.innerWidth;
      height = canvas.clientHeight || window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      nebulaCanvas = paintNebulaBackdrop(width, height);

      for (const mote of dustMotes) {
        mote.x = (mote.x / prevW) * width;
        mote.y = (mote.y / prevH) * height;
      }
    };

    resize();

    if (particlesRef.current.length === 0) {
      const cfg = configRef.current;
      const points = generateFormation(cfg.formation, cfg.particleCount);
      const cx = width / 2;
      const cy = height / 2;
      const scale = Math.max(130, Math.min(340, Math.min(width, height) * 0.31));
      particlesRef.current = points.map((pt, i) => ({
        x: cx + pt.nx * scale,
        y: cy + pt.ny * scale,
        vx: 0,
        vy: 0,
        nx: pt.nx,
        ny: pt.ny,
        nz: pt.nz,
        radial: pt.radial,
        ...createParticleMeta(i),
      }));
    }

    window.addEventListener('resize', resize);

    let rafId = 0;
    let time = 0;
    let spaceTime = 0;
    let currentSpeed = prefersReducedMotion ? 0.15 : configRef.current.rotationSpeed;
    let voiceEnergy = 0;
    let listeningMix = 0;
    let thinkingMix = 0;
    let speakingMix = 0;
    let lastRippleAt = 0;

    const render = () => {
      const cfg = configRef.current;
      const palette = PALETTES[cfg.palette];
      const particles = particlesRef.current;
      const [cr, cg, cb] = palette.coreRgb;
      const [er, eg, eb] = palette.edgeRgb;

      const vState = voiceStateRef.current;
      const thinking = isThinkingRef.current;

      const targetListening = vState === 'ACTIVE_LISTENING' && !thinking ? 1 : 0;
      const targetThinking = thinking ? 1 : 0;
      const targetSpeaking = vState === 'SPEAKING' ? 1 : 0;

      listeningMix += (targetListening - listeningMix) * 0.05;
      thinkingMix += (targetThinking - thinkingMix) * 0.06;
      speakingMix += (targetSpeaking - speakingMix) * 0.08;

      const targetSpeed = prefersReducedMotion ? 0.15 : cfg.rotationSpeed;
      currentSpeed += (targetSpeed - currentSpeed) * 0.06;
      const speedMul = currentSpeed;

      const now = performance.now();
      const sig = voiceSignalRef?.current;
      let targetVoiceEnergy = 0;
      if (sig?.speaking) {
        if (sig.hasBoundary) {
          sig.pulse *= 0.9;
          const syllableMod = 0.72 + 0.28 * Math.sin(now * 0.026);
          targetVoiceEnergy = Math.min(1, 0.14 + sig.pulse * 0.86 * syllableMod);
        } else {
          const elapsedSec = (now - sig.startedAt) / 1000;
          const charIndex = Math.floor(elapsedSec * 14);
          const ch = sig.text[charIndex] ?? '';
          const isPause = ch === ',' || ch === '.' || ch === ';' || ch === ' ';
          targetVoiceEnergy = isPause
            ? 0.16
            : 0.58 + 0.34 * Math.abs(Math.sin(now * 0.018));
        }
      }
      voiceEnergy +=
        (targetVoiceEnergy - voiceEnergy) *
        (targetVoiceEnergy > voiceEnergy ? 0.35 : 0.18);

      const driftBoost = 1 + listeningMix * 0.75 + thinkingMix * 1.1 + speakingMix * 0.55;
      time += 0.012 * speedMul;
      spaceTime += prefersReducedMotion ? 0.002 : 0.012 * driftBoost;

      const cx = width / 2;
      const cy = height / 2;
      const scale = Math.max(130, Math.min(340, Math.min(width, height) * 0.31));

      // 1. Pre-rendered layered deep-space nebulae backdrop
      ctx.drawImage(nebulaCanvas, 0, 0);

      // State-reactive central nebula luminescence & aura
      const auraRadius =
        scale * (1.65 + listeningMix * 0.34 + thinkingMix * 0.2 + voiceEnergy * 0.34);
      const auraAlphaCenter =
        0.06 + listeningMix * 0.055 + thinkingMix * 0.075 + voiceEnergy * 0.12;
      const auraAlphaMid =
        0.025 + listeningMix * 0.03 + thinkingMix * 0.04 + voiceEnergy * 0.06;

      const centerAura = ctx.createRadialGradient(cx, cy, 6, cx, cy, auraRadius);
      centerAura.addColorStop(0, `rgba(${cr}, ${cg}, ${cb}, ${auraAlphaCenter.toFixed(3)})`);
      centerAura.addColorStop(0.36, `rgba(${er}, ${eg}, ${eb}, ${auraAlphaMid.toFixed(3)})`);
      centerAura.addColorStop(
        0.72,
        `rgba(15, 28, 68, ${(0.015 + listeningMix * 0.022 + thinkingMix * 0.025).toFixed(3)})`
      );
      centerAura.addColorStop(1, 'rgba(2, 3, 8, 0)');
      ctx.fillStyle = centerAura;
      ctx.fillRect(0, 0, width, height);

      // 2. Distant starfield (tiny static & twinkling stars)
      for (let i = 0; i < distantStars.length; i++) {
        const star = distantStars[i];
        const px = star.xNorm * width;
        const py = star.yNorm * height;

        const twinkle = prefersReducedMotion
          ? 1
          : 0.62 + 0.38 * Math.sin(spaceTime * star.twinkleSpeed + star.twinklePhase);
        const distToCore = Math.hypot(px - cx, py - cy);
        const nearCoreBoost =
          distToCore < scale * 2.0
            ? (1 - distToCore / (scale * 2.0)) * (0.11 + listeningMix * 0.15 + voiceEnergy * 0.16)
            : 0;
        const alpha = Math.min(0.62, star.baseAlpha * twinkle + nearCoreBoost);

        ctx.fillStyle = `rgba(${star.tint}, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(px, py, star.size, 0, Math.PI * 2);
        ctx.fill();
      }

      // 3. Mid-ground drifting dust motes with gravitational pull / cosmic vortex & depth acceleration
      const maxDim = Math.hypot(width, height) * 0.55;
      for (let i = 0; i < dustMotes.length; i++) {
        const m = dustMotes[i];
        if (!prefersReducedMotion) {
          const dx = m.x - cx;
          const dy = m.y - cy;
          const dist = Math.hypot(dx, dy) || 1;

          // Subtle infinite-depth radial expansion when listening, inward vortex pull when thinking
          const radialFlow =
            listeningMix * 0.26 * m.depth - thinkingMix * 0.72 * Math.min(1.5, scale / dist);
          const vortexTangential = thinkingMix * 0.65 * Math.min(1.4, (scale * 1.4) / dist);

          m.x +=
            m.vx * driftBoost +
            (dx / dist) * radialFlow +
            (-dy / dist) * vortexTangential;
          m.y +=
            m.vy * driftBoost +
            (dy / dist) * radialFlow +
            (dx / dist) * vortexTangential;

          if (m.x < -20) m.x = width + 20;
          else if (m.x > width + 20) m.x = -20;
          if (m.y < -20) m.y = height + 20;
          else if (m.y > height + 20) m.y = -20;

          // Respawn motes pulled all the way into the thinking core back out in deep space
          if (thinkingMix > 0.25 && dist < scale * 0.35) {
            const respawnAngle = m.phase + spaceTime * 1.7;
            const respawnDist = maxDim * (0.65 + (i % 5) * 0.08);
            m.x = cx + Math.cos(respawnAngle) * respawnDist;
            m.y = cy + Math.sin(respawnAngle) * respawnDist;
          }
        }

        const drawX = m.x;
        const drawY = m.y;
        const distFromCore = Math.hypot(drawX - cx, drawY - cy);
        const coreProximity = Math.max(0, 1 - distFromCore / (scale * 2.0));

        // Pick up subtle cyan/glacier glow when drifting near the core
        const mr = Math.round(130 + (er - 130) * coreProximity + (cr - er) * coreProximity * 0.4);
        const mg = Math.round(145 + (eg - 145) * coreProximity + (cg - eg) * coreProximity * 0.4);
        const mb = Math.round(168 + (eb - 168) * coreProximity + (cb - eb) * coreProximity * 0.4);
        const alpha = Math.min(
          0.56,
          m.alpha + coreProximity * (0.17 + listeningMix * 0.14 + voiceEnergy * 0.16)
        );

        ctx.fillStyle = `rgba(${mr}, ${mg}, ${mb}, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(drawX, drawY, m.size * (1 + coreProximity * 0.3), 0, Math.PI * 2);
        ctx.fill();
      }

      // 4. Stardust orbital streams gently circling the core
      for (let i = 0; i < orbitalMotes.length; i++) {
        const om = orbitalMotes[i];
        if (!prefersReducedMotion) {
          const orbitRate = 1 + listeningMix * 0.65 + thinkingMix * 2.2 + voiceEnergy * 0.6;
          om.angle += om.angularSpeed * orbitRate;
        }
        const inwardPull = thinkingMix * 0.22;
        const breathPull = Math.sin(spaceTime * 0.9 + om.phase) * om.radialOsc;
        const orbitRadius = scale * (om.radiusRatio - inwardPull + breathPull);

        const ox = cx + Math.cos(om.angle) * orbitRadius;
        const oy = cy + Math.sin(om.angle) * orbitRadius * 0.88;
        const glowMix = Math.max(0, 1 - (om.radiusRatio - 1.0) / 1.3);
        const alpha = Math.min(
          0.54,
          om.alpha * (0.55 + listeningMix * 0.3 + thinkingMix * 0.4 + voiceEnergy * 0.35)
        );

        const or = Math.round(er + (cr - er) * glowMix);
        const og = Math.round(eg + (cg - eg) * glowMix);
        const ob = Math.round(eb + (cb - eb) * glowMix);

        ctx.fillStyle = `rgba(${or}, ${og}, ${ob}, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(ox, oy, om.size, 0, Math.PI * 2);
        ctx.fill();
      }

      // 5. Speaking energy ripples emitted into the surrounding starfield
      const ripples = ripplesRef.current;
      if (!prefersReducedMotion && sig?.speaking) {
        const rippleInterval = voiceEnergy > 0.55 ? 360 : 580;
        if (now - lastRippleAt > rippleInterval) {
          lastRippleAt = now;
          ripples.push({
            radius: scale * 0.92,
            maxRadius: Math.max(width, height) * 0.68,
            alpha: 0.14 + voiceEnergy * 0.2,
            speed: 2.4 + voiceEnergy * 2.2,
            lineWidth: 0.9 + voiceEnergy * 0.8,
          });
        }
      }

      for (let i = ripples.length - 1; i >= 0; i--) {
        const ripple = ripples[i];
        ripple.radius += ripple.speed;
        ripple.alpha *= 0.972;

        if (ripple.alpha < 0.01 || ripple.radius >= ripple.maxRadius) {
          ripples.splice(i, 1);
          continue;
        }

        ctx.strokeStyle = `rgba(${cr}, ${cg}, ${cb}, ${ripple.alpha.toFixed(3)})`;
        ctx.lineWidth = ripple.lineWidth;
        ctx.beginPath();
        ctx.arc(cx, cy, ripple.radius, 0, Math.PI * 2);
        ctx.stroke();
      }

      // 6. Central Glacier Blue 1,000-point autonomous particle sculpture
      const spring = cfg.springTension;
      const damping = 0.875;

      const len = particles.length;
      const baseTiltX = prefersReducedMotion ? 0 : Math.sin(time * 0.32) * 0.14;
      const baseRotY = prefersReducedMotion ? 0 : time * 0.18;

      for (let i = 0; i < len; i++) {
        const p = particles[i];

        // Natural automatic independent per-particle rotation
        if (!prefersReducedMotion) {
          p.spinAngle += p.spinSpeed * speedMul;
          p.localAngle += p.localSpeed * speedMul;
        }

        let pRotY = baseRotY;
        let pRotX = baseTiltX;
        let pRotZ = 0;

        if (cfg.formation === 'sphere') {
          pRotY = p.spinAngle;
          pRotX = baseTiltX + Math.sin(p.spinAngle * 0.5 + p.phase) * 0.22;
        } else if (cfg.formation === 'ring') {
          pRotZ = p.spinAngle;
          pRotY = baseRotY * 0.7 + Math.cos(p.phase) * 0.18;
          pRotX = 0.42 + Math.sin(time * 0.25 + p.phase * 0.2) * 0.08;
        } else if (cfg.formation === 'spiral') {
          pRotZ = (prefersReducedMotion ? 0 : time * 0.14) + p.spinAngle * 0.22;
          pRotX = Math.sin(time * 0.25) * 0.18;
        } else {
          pRotY = baseRotY;
          pRotX = baseTiltX;
        }

        const cosY = Math.cos(pRotY);
        const sinY = Math.sin(pRotY);
        const cosX = Math.cos(pRotX);
        const sinX = Math.sin(pRotX);
        const cosZ = Math.cos(pRotZ);
        const sinZ = Math.sin(pRotZ);

        const zx = p.nx * cosZ - p.ny * sinZ;
        const zy = p.nx * sinZ + p.ny * cosZ;

        const rx = zx * cosY - p.nz * sinY;
        const rz1 = zx * sinY + p.nz * cosY;
        const ry = zy * cosX - rz1 * sinX;
        const rz = zy * sinX + rz1 * cosX;

        const localOx = Math.cos(p.localAngle) * p.localRadius;
        const localOy = Math.sin(p.localAngle) * p.localRadius;

        const acousticWave = prefersReducedMotion
          ? 0
          : voiceEnergy *
            (0.085 + 0.045 * Math.sin(now * 0.032 + p.radial * 11 + p.phase * 2));
        const breath =
          (prefersReducedMotion ? 1 : 1 + Math.sin(time * 1.4 + p.phase) * 0.025) +
          acousticWave;
        const perspective = 1 / (1 - rz * 0.22);

        const vibX = prefersReducedMotion
          ? 0
          : Math.sin(now * 0.065 + p.phase * 9) * voiceEnergy * 5.2;
        const vibY = prefersReducedMotion
          ? 0
          : Math.cos(now * 0.072 + p.phase * 7) * voiceEnergy * 5.2;

        const homeX = cx + (rx * breath + localOx) * scale * perspective + vibX;
        const homeY = cy + (ry * breath + localOy) * scale * perspective + vibY;

        // Spring pull toward centered home coordinate
        p.vx += (homeX - p.x) * spring;
        p.vy += (homeY - p.y) * spring;

        p.vx *= damping;
        p.vy *= damping;
        p.x += p.vx;
        p.y += p.vy;

        const speed = Math.hypot(p.vx, p.vy);
        const excite = Math.min(1, speed * 0.055 + voiceEnergy * 0.65);
        const depthNorm = Math.max(0, Math.min(1, (rz + 1) * 0.5));

        const mix = p.radial * (1 - excite * 0.65);
        const r = Math.round(cr + (er - cr) * mix);
        const g = Math.round(cg + (eg - cg) * mix);
        const b = Math.round(cb + (eb - cb) * mix);

        const alpha = Math.min(1, 0.34 + depthNorm * 0.45 + excite * 0.4);
        const dotRadius = p.baseSize * (0.72 + depthNorm * 0.48 + excite * 0.45);

        ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, dotRadius, 0, Math.PI * 2);
        ctx.fill();
      }

      // Optional constellation links between nearby particles
      if (cfg.showLinks) {
        const linkDist = 42;
        const linkDistSq = linkDist * linkDist;
        const step = len > 1400 ? 2 : 1;
        ctx.lineWidth = 0.75;

        for (let i = 0; i < len; i += step) {
          const a = particles[i];
          let linksForNode = 0;
          for (let j = i + step; j < Math.min(len, i + 45 * step); j += step) {
            const b = particles[j];
            const dx = a.x - b.x;
            const dy = a.y - b.y;
            const dSq = dx * dx + dy * dy;
            if (dSq < linkDistSq) {
              const alpha = (1 - Math.sqrt(dSq) / linkDist) * 0.24;
              ctx.strokeStyle = `rgba(${cr}, ${cg}, ${cb}, ${alpha.toFixed(3)})`;
              ctx.beginPath();
              ctx.moveTo(a.x, a.y);
              ctx.lineTo(b.x, b.y);
              ctx.stroke();
              linksForNode++;
              if (linksForNode >= 2) break;
            }
          }
        }
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [voiceSignalRef]);

  return (
    <canvas
      ref={canvasRef}
      aria-label="Centered autonomous particle sculpture in deep space"
      className="pointer-events-none fixed inset-0 h-full w-full block select-none"
    />
  );
};
