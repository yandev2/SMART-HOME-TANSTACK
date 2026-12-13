import { memo, useEffect, useRef } from 'react';

interface Star {
  x: number;
  y: number;
  radius: number;
  depth: number;
  baseAlpha: number;
  twinkleSpeed: number;
  twinkleOffset: number;
  tint: 'white' | 'primary' | 'accent' | 'ice';
  hasCrossflare: boolean;
  driftX: number;
  driftY: number;
}

interface DustCluster {
  x: number;
  y: number;
  radius: number;
  z: number;
  useAccent: boolean;
}

interface ShootingStar {
  x: number;
  y: number;
  vx: number;
  vy: number;
  length: number;
  life: number;
  maxLife: number;
}

interface GalaxyPalette {
  starPrimary: string;
  starSecondary: string;
  starAccent: string;
  starIce: string;
  constellation: string;
  dustPrimary: string;
  dustAccent: string;
  isDark: boolean;
}

function isDarkModeActive(): boolean {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  const content = meta?.content?.trim();
  if (content === 'dark') return true;
  if (content === 'light') return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

function readGalaxyPalette(): GalaxyPalette {
  const styles = window.getComputedStyle(document.documentElement);
  const dark = isDarkModeActive();
  return {
    starPrimary:
      styles.getPropertyValue('--galaxy-star-primary').trim() ||
      (dark ? 'rgb(248 250 252 / 0.92)' : 'rgb(37 99 235 / 0.72)'),
    starSecondary:
      styles.getPropertyValue('--galaxy-star-secondary').trim() ||
      (dark ? 'rgb(147 197 253 / 0.85)' : 'rgb(99 102 241 / 0.65)'),
    starAccent: dark ? 'rgb(167 139 250 / 0.88)' : 'rgb(124 58 237 / 0.58)',
    starIce: dark ? 'rgb(186 230 253 / 0.9)' : 'rgb(56 189 248 / 0.62)',
    constellation:
      styles.getPropertyValue('--galaxy-constellation').trim() ||
      (dark ? 'rgb(125 211 252 / 0.3)' : 'rgb(59 130 246 / 0.22)'),
    dustPrimary: dark ? 'rgba(59, 130, 246, 0.085)' : 'rgba(59, 130, 246, 0.09)',
    dustAccent: dark ? 'rgba(139, 92, 246, 0.085)' : 'rgba(139, 92, 246, 0.08)',
    isDark: dark,
  };
}

function createStars(width: number, height: number, count: number): Star[] {
  const stars: Star[] = [];
  for (let i = 0; i < count; i++) {
    const band = i % 10;
    const depth =
      band < 5
        ? 0.2 + Math.random() * 0.22
        : band < 8
          ? 0.45 + Math.random() * 0.27
          : 0.76 + Math.random() * 0.24;

    const roll = Math.random();
    const tint: Star['tint'] =
      roll > 0.84 ? 'primary' : roll > 0.68 ? 'accent' : roll > 0.5 ? 'ice' : 'white';

    stars.push({
      x: Math.random() * width,
      y: Math.random() * height,
      radius: (0.55 + depth * 1.35) * (Math.random() * 0.4 + 0.8),
      depth,
      baseAlpha: 0.32 + depth * 0.62,
      twinkleSpeed: 0.9 + Math.random() * 1.5,
      twinkleOffset: Math.random() * Math.PI * 2,
      tint,
      hasCrossflare: depth > 0.84 && Math.random() > 0.55,
      driftX: (Math.random() - 0.5) * 8 * depth,
      driftY: (Math.random() - 0.5) * 5 * depth,
    });
  }
  return stars;
}

function createDustClusters(width: number, height: number): DustCluster[] {
  return Array.from({ length: 4 }, (_, i) => ({
    x: width * (0.16 + i * 0.23),
    y: height * (0.2 + (i % 2) * 0.46),
    radius: Math.max(width, height) * (0.22 + (i % 3) * 0.07),
    z: 0.12 + i * 0.06,
    useAccent: i % 2 === 1,
  }));
}

function readActiveScrollY(): number {
  const mainScroller = document.querySelector<HTMLElement>('[data-parallax-scroll-root]');
  const mainScrollTop = mainScroller?.scrollTop ?? 0;
  return (window.scrollY || 0) + mainScrollTop;
}

export const GalaxyParallaxBackground = memo(function GalaxyParallaxBackground() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const nebulaPrimaryRef = useRef<HTMLDivElement>(null);
  const nebulaSecondaryRef = useRef<HTMLDivElement>(null);
  const nebulaTertiaryRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let prefersReducedMotion = reducedMotionQuery.matches;
    let palette = readGalaxyPalette();

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 1.75);
    let stars: Star[] = [];
    let dustClusters: DustCluster[] = [];
    let shootingStar: ShootingStar | null = null;
    let nextShootAtSec = 4;

    let scrollY = readActiveScrollY();
    let lastScrollY = scrollY;
    let scrollVelocity = 0;

    const pointer = {
      targetX: 0,
      targetY: 0,
      currentX: 0,
      currentY: 0,
      clientX: -9999,
      clientY: -9999,
      active: false,
    };

    const nearX = new Float32Array(32);
    const nearY = new Float32Array(32);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 1.75);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${String(width)}px`;
      canvas.style.height = `${String(height)}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const starCount = Math.max(70, Math.min(160, Math.floor((width * height) / 11_000)));
      stars = createStars(width, height, starCount);
      dustClusters = createDustClusters(width, height);
    };

    resize();

    const handlePointerMove = (e: PointerEvent) => {
      if (prefersReducedMotion) return;
      pointer.targetX = (e.clientX / Math.max(1, width) - 0.5) * 2;
      pointer.targetY = (e.clientY / Math.max(1, height) - 0.5) * 2;
      pointer.clientX = e.clientX;
      pointer.clientY = e.clientY;
      pointer.active = true;
    };

    const handlePointerLeave = () => {
      pointer.targetX = 0;
      pointer.targetY = 0;
      pointer.active = false;
    };

    let rafId = 0;
    let lastTime = window.performance.now();
    let elapsedSec = 0;

    const resolveStarColor = (tint: Star['tint']): string => {
      switch (tint) {
        case 'primary':
          return palette.starSecondary;
        case 'accent':
          return palette.starAccent;
        case 'ice':
          return palette.starIce;
        default:
          return palette.starPrimary;
      }
    };

    const drawFrame = (dtSec: number) => {
      elapsedSec += dtSec;

      const nextScrollY = readActiveScrollY();
      const deltaScroll = nextScrollY - lastScrollY;
      lastScrollY = nextScrollY;
      scrollY = nextScrollY;
      scrollVelocity = prefersReducedMotion ? 0 : scrollVelocity * 0.85 + deltaScroll * 0.15;

      const lerp = 1 - Math.exp(-dtSec * 5.2);
      pointer.currentX += (pointer.targetX - pointer.currentX) * lerp;
      pointer.currentY += (pointer.targetY - pointer.currentY) * lerp;

      if (!prefersReducedMotion) {
        if (nebulaPrimaryRef.current) {
          const tx = -pointer.currentX * 26;
          const ty = -pointer.currentY * 22 - scrollY * 0.14;
          nebulaPrimaryRef.current.style.transform = `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0)`;
        }
        if (nebulaSecondaryRef.current) {
          const tx = pointer.currentX * 32;
          const ty = pointer.currentY * 26 + scrollY * 0.18;
          nebulaSecondaryRef.current.style.transform = `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0)`;
        }
        if (nebulaTertiaryRef.current) {
          const tx = -pointer.currentX * 16;
          const ty = pointer.currentY * 16 - scrollY * 0.09;
          nebulaTertiaryRef.current.style.transform = `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0)`;
        }
      }

      ctx.clearRect(0, 0, width, height);

      // 1. Deep-space dust clusters shifting gently with scroll + pointer parallax (MyPorto)
      for (const cluster of dustClusters) {
        const span = height + cluster.radius;
        const rawY = (cluster.y - scrollY * cluster.z * 0.25) % span;
        const wrappedY = rawY < -cluster.radius * 0.5 ? rawY + span : rawY;
        const px = cluster.x + pointer.currentX * cluster.z * 30;
        const dustColor = cluster.useAccent ? palette.dustAccent : palette.dustPrimary;

        const grad = ctx.createRadialGradient(px, wrappedY, 0, px, wrappedY, cluster.radius);
        grad.addColorStop(0, dustColor);
        grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = grad;
        ctx.globalAlpha = 1;
        ctx.beginPath();
        ctx.arc(px, wrappedY, cluster.radius, 0, Math.PI * 2);
        ctx.fill();
      }

      // 2. Multi-layer parallax stars + scroll-velocity warp trails + cross-flare
      let nearCount = 0;
      const maxConstellationDistSq = 135 * 135;
      const warpStretch = Math.min(16, Math.abs(scrollVelocity) * 0.36);

      for (let i = 0; i < stars.length; i++) {
        const star = stars[i];
        if (!star) continue;

        if (!prefersReducedMotion) {
          star.x += star.driftX * dtSec;
          star.y += star.driftY * dtSec;
          if (star.x < -16) star.x = width + 16;
          else if (star.x > width + 16) star.x = -16;
          if (star.y < -16) star.y = height + 16;
          else if (star.y > height + 16) star.y = -16;
        }

        const rawPx = star.x + pointer.currentX * 36 * star.depth;
        const rawPy =
          star.y - scrollY * (0.08 + star.depth * 0.42) + pointer.currentY * 32 * star.depth;

        const px = ((rawPx % width) + width) % width;
        const py = ((rawPy % height) + height) % height;

        const twinkle = prefersReducedMotion
          ? 0.85
          : 0.58 + 0.42 * Math.sin(elapsedSec * star.twinkleSpeed + star.twinkleOffset);
        const alpha = Math.min(1, star.baseAlpha * twinkle * (palette.isDark ? 1 : 0.65));
        const color = resolveStarColor(star.tint);

        if (warpStretch > 1.2 && star.depth > 0.35) {
          const tail = warpStretch * star.depth;
          ctx.strokeStyle = color;
          ctx.globalAlpha = alpha * 0.72;
          ctx.lineWidth = Math.max(0.8, star.radius * 1.15);
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(px, py + (scrollVelocity >= 0 ? tail : -tail));
          ctx.stroke();
        }

        ctx.fillStyle = color;
        ctx.globalAlpha = alpha;
        ctx.beginPath();
        ctx.arc(px, py, star.radius, 0, Math.PI * 2);
        ctx.fill();

        if (star.hasCrossflare) {
          const flare = star.radius * 3.6;
          ctx.strokeStyle = color;
          ctx.globalAlpha = alpha * 0.35;
          ctx.lineWidth = 0.75;
          ctx.beginPath();
          ctx.moveTo(px - flare, py);
          ctx.lineTo(px + flare, py);
          ctx.moveTo(px, py - flare);
          ctx.lineTo(px, py + flare);
          ctx.stroke();
        }

        if (pointer.active && !prefersReducedMotion && nearCount < nearX.length) {
          const dx = px - pointer.clientX;
          const dy = py - pointer.clientY;
          if (dx * dx + dy * dy < maxConstellationDistSq) {
            nearX[nearCount] = px;
            nearY[nearCount] = py;
            nearCount += 1;
          }
        }
      }

      // 3. Interactive Constellation Lines near cursor
      if (pointer.active && !prefersReducedMotion && nearCount > 0) {
        ctx.strokeStyle = palette.constellation;
        ctx.lineWidth = 0.85;
        ctx.globalAlpha = 0.48;
        ctx.beginPath();
        for (let i = 0; i < nearCount; i++) {
          const ax = nearX[i] ?? 0;
          const ay = nearY[i] ?? 0;
          ctx.moveTo(ax, ay);
          ctx.lineTo(pointer.clientX, pointer.clientY);

          for (let j = i + 1; j < nearCount; j++) {
            const bx = nearX[j] ?? 0;
            const by = nearY[j] ?? 0;
            const dx = ax - bx;
            const dy = ay - by;
            if (dx * dx + dy * dy < 95 * 95) {
              ctx.moveTo(ax, ay);
              ctx.lineTo(bx, by);
            }
          }
        }
        ctx.stroke();
      }

      // 4. Periodic Shooting Star / Meteor
      if (!prefersReducedMotion) {
        if (!shootingStar && elapsedSec >= nextShootAtSec) {
          shootingStar = {
            x: width * (0.15 + Math.random() * 0.65),
            y: height * (0.06 + Math.random() * 0.25),
            vx: 380 + Math.random() * 200,
            vy: 200 + Math.random() * 120,
            length: 90 + Math.random() * 45,
            life: 0,
            maxLife: 0.75,
          };
        }

        if (shootingStar) {
          shootingStar.x += shootingStar.vx * dtSec;
          shootingStar.y += shootingStar.vy * dtSec;
          shootingStar.life += dtSec;

          const progress = Math.min(1, shootingStar.life / shootingStar.maxLife);
          const fade = Math.sin(progress * Math.PI);
          const speed = Math.hypot(shootingStar.vx, shootingStar.vy) || 1;
          const tailX = shootingStar.x - (shootingStar.vx / speed) * shootingStar.length;
          const tailY = shootingStar.y - (shootingStar.vy / speed) * shootingStar.length;

          ctx.strokeStyle = palette.starSecondary;
          ctx.globalAlpha = fade * 0.72;
          ctx.lineWidth = 1.6;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(shootingStar.x, shootingStar.y);
          ctx.lineTo(tailX, tailY);
          ctx.stroke();

          if (shootingStar.life >= shootingStar.maxLife) {
            shootingStar = null;
            nextShootAtSec = elapsedSec + 4.5 + Math.random() * 4.5;
          }
        }
      }

      ctx.globalAlpha = 1;
    };

    const refreshPalette = () => {
      palette = readGalaxyPalette();
      if (prefersReducedMotion) {
        drawFrame(0);
      }
    };

    const colorSchemeMedia = window.matchMedia('(prefers-color-scheme: dark)');
    const metaObserver = new MutationObserver(refreshPalette);
    const colorSchemeMeta = document.querySelector('meta[name="color-scheme"]');
    if (colorSchemeMeta) {
      metaObserver.observe(colorSchemeMeta, { attributes: true, attributeFilter: ['content'] });
    }
    metaObserver.observe(document.head, { childList: true });

    const loop = (now: number) => {
      if (!document.hidden && !prefersReducedMotion) {
        const dtSec = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
        lastTime = now;
        drawFrame(dtSec);
      } else {
        lastTime = now;
      }
      rafId = window.requestAnimationFrame(loop);
    };

    const handleReducedMotionChange = (e: MediaQueryListEvent) => {
      prefersReducedMotion = e.matches;
      window.cancelAnimationFrame(rafId);
      if (prefersReducedMotion) {
        drawFrame(0);
      } else {
        lastTime = window.performance.now();
        rafId = window.requestAnimationFrame(loop);
      }
    };

    const handleVisibilityChange = () => {
      if (!document.hidden) {
        lastTime = window.performance.now();
      }
    };

    window.addEventListener('resize', resize);
    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerleave', handlePointerLeave);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    colorSchemeMedia.addEventListener('change', refreshPalette);
    reducedMotionQuery.addEventListener('change', handleReducedMotionChange);

    drawFrame(0);
    if (!prefersReducedMotion) {
      rafId = window.requestAnimationFrame(loop);
    }

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerleave', handlePointerLeave);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      colorSchemeMedia.removeEventListener('change', refreshPalette);
      reducedMotionQuery.removeEventListener('change', handleReducedMotionChange);
      metaObserver.disconnect();
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="galaxy-stage pointer-events-none fixed inset-0 -z-10 overflow-hidden"
    >
      <div className="galaxy-base-gradient" />

      <div ref={nebulaPrimaryRef} className="galaxy-nebula galaxy-nebula--primary" />
      <div ref={nebulaSecondaryRef} className="galaxy-nebula galaxy-nebula--accent" />
      <div ref={nebulaTertiaryRef} className="galaxy-nebula galaxy-nebula--deep" />

      <div className="galaxy-grid-mesh" />
      <canvas ref={canvasRef} className="galaxy-canvas" />
      <div className="galaxy-vignette" />
    </div>
  );
});
