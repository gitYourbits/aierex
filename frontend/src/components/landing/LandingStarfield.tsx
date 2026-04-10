import { useEffect, useRef } from "react";

type Props = { isDark: boolean };

type Star = {
  nx: number;
  ny: number;
  z: number;
  r: number;
  tw: number;
  ph: number;
  drift: number;
  bright: boolean;
};

function buildStars(count: number, rnd: () => number): Star[] {
  const out: Star[] = [];
  for (let i = 0; i < count; i++) {
    const z = Math.pow(rnd(), 1.38);
    out.push({
      nx: rnd(),
      ny: rnd(),
      z,
      r: 0.35 + rnd() * (0.75 + z * 1.15),
      tw: 0.5 + rnd() * 2.4,
      ph: rnd() * Math.PI * 2,
      drift: 2.5 + rnd() * 16,
      bright: z > 0.62 && rnd() > 0.5,
    });
  }
  return out.sort((a, b) => a.z - b.z);
}

/**
 * Deep background: layered depth via z (size/opacity), slow drift for parallax, sine twinkle.
 * `screen` / `multiply` blend reads as subtle 3D sparkle over the page bg. Respects reduced motion.
 */
export function LandingStarfield({ isDark }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let seed = 582_911;
    const rnd = () => {
      seed = (seed * 16_807) % 2_147_483_647;
      return (seed - 1) / 2_147_483_646;
    };
    const stars = buildStars(260, rnd);

    let raf = 0;
    const t0 = performance.now();
    let w = 0;
    let h = 0;
    let dpr = 1;

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener("resize", resize);

    const loop = (t: number) => {
      const elapsed = (t - t0) / 1000;
      ctx.clearRect(0, 0, w, h);

      for (const s of stars) {
        const tw = reduceMotion
          ? 0.52 + 0.28 * Math.sin(s.ph)
          : 0.34 + 0.58 * (0.5 + 0.5 * Math.sin(elapsed * s.tw + s.ph));

        const dx = reduceMotion ? 0 : elapsed * s.drift * (0.12 + s.z * 0.88) * 0.45;
        const dy = reduceMotion ? 0 : elapsed * s.drift * 0.07 * (s.z - 0.25);
        let x = s.nx * w + dx;
        let y = s.ny * h + dy;
        x = ((x % w) + w) % w;
        y = ((y % h) + h) % h;

        const depthAlpha = 0.22 + 0.78 * s.z;
        /* Light: darker slate-blue stars + higher contrast; dark: soft green-white */
        ctx.globalAlpha = Math.min(1, tw * depthAlpha * (isDark ? 0.92 : 1.02));

        const glow = s.bright && s.z > 0.58 && !reduceMotion;
        if (glow) {
          ctx.shadowBlur = 3 + s.z * 9;
          ctx.shadowColor = isDark ? "rgba(165, 220, 185, 0.75)" : "rgba(45, 85, 150, 0.45)";
        } else {
          ctx.shadowBlur = 0;
        }

        ctx.fillStyle = isDark
          ? s.bright
            ? "rgba(235, 252, 242, 1)"
            : "rgba(190, 230, 205, 0.92)"
          : s.bright
            ? "rgba(18, 42, 78, 0.82)"
            : "rgba(32, 58, 98, 0.58)";

        ctx.beginPath();
        ctx.arc(x, y, s.r, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.shadowBlur = 0;
      if (!reduceMotion) {
        raf = requestAnimationFrame(loop);
      }
    };

    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, [isDark]);

  return (
    <canvas
      ref={canvasRef}
      className="absolute inset-0 h-full w-full"
      style={{
        mixBlendMode: isDark ? "screen" : "multiply",
        opacity: isDark ? 0.88 : 0.78,
      }}
      aria-hidden
    />
  );
}
