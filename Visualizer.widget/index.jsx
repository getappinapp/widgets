import { useEffect, useRef } from "appinapp-react";
import { onAudioFrame } from "appinapp-audio";

const DEF = {
  size: 0.4,
  sens: 1,
  smooth: 0.5,
  spin: 0,
  rev: false,
  mirror: false,
  lines: 2,
  ls0: 1,
  ls1: 1,
  ls2: 1,
  ls3: 1,
  ls4: 1,
  width: 2.4,
  glow: 10,
  openring: false,
  minarc: 0.08,
  c1: "#ffffff",
  c2: "#9a9a9a",
  bg: "#050505",
  bgon: false,
};

const M = 160,
  TAU = Math.PI * 2;
const lerp = (a, b, k) => a + (b - a) * k;
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, k) => {
  const A = hex(a),
    B = hex(b);
  return "rgb(" + A.map((x, i) => Math.round(lerp(x, B[i], k))).join(",") + ")";
};
function blur(src, dst, w) {
  for (let i = 0; i < M; i++) {
    let s = 0;
    for (let j = -w; j <= w; j++) s += src[(i + j + M) % M];
    dst[i] = s / (2 * w + 1);
  }
}

const PolarViz = () => {
  const wrap = useRef(null);
  const cv = useRef(null);

  useEffect(() => {
    const S = DEF;
    const ctx = cv.current.getContext("2d");
    let dpr = 1,
      W = 0,
      H = 0;
    const fit = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = cv.current.width = Math.max(
        1,
        Math.floor(wrap.current.clientWidth * dpr),
      );
      H = cv.current.height = Math.max(
        1,
        Math.floor(wrap.current.clientHeight * dpr),
      );
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(wrap.current);

    // audio: keep only the latest frame; draw from requestAnimationFrame
    let frame = null,
      lastFrame = 0,
      peak = 0.05;
    const unsub = onAudioFrame((f) => {
      frame = f;
      lastFrame = performance.now();
    });

    const raw = new Float32Array(M),
      tmp = new Float32Array(M),
      tmp2 = new Float32Array(M);
    const vals = [0, 1, 2, 3, 4].map(() => new Float32Array(M));
    const fr = [1, 1, 1, 1, 1];
    let rot = 0,
      last = performance.now();

    function readSpectrum() {
      const s = S,
        n = s.lines;
      const live = frame && performance.now() - lastFrame < 600;
      const arr = live ? frame.spectrum : null;
      const N = arr ? arr.length : 64;
      if (arr) {
        let mx = 0;
        for (let i = 0; i < N; i++) if (arr[i] > mx) mx = arr[i];
        peak = Math.max(peak * 0.995, mx, 0.05); // auto gain
      }
      for (let j = 0; j < n; j++) {
        const lo = Math.floor((N - 1) * Math.pow(j / n, 1.8));
        let hi = Math.floor((N - 1) * Math.pow((j + 1) / n, 1.8));
        if (hi <= lo) hi = lo + 1;
        const boost = 1 + 1.4 * (n > 1 ? j / (n - 1) : 0);
        for (let i = 0; i < M; i++) {
          const ph = s.mirror ? 1 - Math.abs((2 * i) / M - 1) : i / M;
          let v = 0;
          if (arr) {
            const x = lo + ph * (hi - lo),
              a = Math.floor(x),
              b = Math.min(N - 1, a + 1);
            v = lerp(arr[a], arr[b], x - a) / peak;
          }
          raw[i] = Math.min(1, v * boost);
        }
        blur(raw, tmp, 3);
        blur(tmp, tmp2, 3);
        blur(tmp2, tmp, 2);
        const shift = s.mirror ? 0 : Math.floor((M * j) / (n + 1)),
          sc = 1 - 0.1 * j;
        const att = Math.max(0.04, (0.8 - 0.6 * s.smooth) * sc);
        const dec = Math.max(0.02, (0.3 - 0.26 * s.smooth) * sc);
        const v = vals[j];
        for (let i = 0; i < M; i++) {
          const t = tmp[(i + shift) % M];
          v[i] = t > v[i] ? lerp(v[i], t, att) : lerp(v[i], t, dec);
        }
      }
    }

    function curve(cx, cy, v, r0, base, gain, style, width, glow, frac) {
      if (width <= 0 || frac <= 0.005) return;
      const closed = frac >= 0.995,
        N = closed ? M : Math.max(8, Math.floor(M * frac)),
        pts = [];
      for (let i = 0; i < N; i++) {
        let a, r;
        if (closed) {
          a = -Math.PI / 2 + r0 + (i / M) * TAU;
          r = base + gain * v[i];
        } else {
          const t = i / (N - 1),
            off = (t - 0.5) * frac;
          a = -Math.PI / 2 + r0 + off * TAU;
          const vi = Math.floor(((off + 1) % 1) * M) % M,
            tap = Math.min(1, Math.sin(Math.PI * t) * 4);
          r = base + gain * v[vi] * tap;
        }
        pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
      }
      const mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
      ctx.beginPath();
      if (closed) {
        const m0 = mid(pts[N - 1], pts[0]);
        ctx.moveTo(m0[0], m0[1]);
        for (let i = 0; i < N; i++) {
          const m = mid(pts[i], pts[(i + 1) % N]);
          ctx.quadraticCurveTo(pts[i][0], pts[i][1], m[0], m[1]);
        }
        ctx.closePath();
      } else {
        ctx.moveTo(pts[0][0], pts[0][1]);
        for (let i = 1; i < N - 1; i++) {
          const m = mid(pts[i], pts[i + 1]);
          ctx.quadraticCurveTo(pts[i][0], pts[i][1], m[0], m[1]);
        }
        ctx.lineTo(pts[N - 1][0], pts[N - 1][1]);
      }
      let paint = style;
      if (!closed && ctx.createConicGradient) {
        const col = (al) =>
          style.replace("rgb(", "rgba(").replace(")", "," + al + ")");
        const g = ctx.createConicGradient(
          -Math.PI / 2 + r0 - frac * Math.PI,
          cx,
          cy,
        );
        g.addColorStop(0, col(0));
        g.addColorStop(frac * 0.3, col(1));
        g.addColorStop(frac * 0.7, col(1));
        g.addColorStop(frac, col(0));
        g.addColorStop(1, col(0));
        paint = g;
      }
      ctx.strokeStyle = paint;
      ctx.lineWidth = width;
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      ctx.shadowColor = style;
      ctx.shadowBlur = glow;
      ctx.stroke();
      ctx.shadowBlur = 0;
    }

    let raf = 0;
    const draw = (now) => {
      raf = requestAnimationFrame(draw);
      const s = S,
        dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      rot += ((s.spin * (s.rev ? -1 : 1) * Math.PI) / 180) * dt;
      readSpectrum();
      ctx.clearRect(0, 0, W, H);
      if (s.bgon) {
        ctx.fillStyle = s.bg;
        ctx.fillRect(0, 0, W, H);
        const g = ctx.createRadialGradient(
          W * 0.3,
          H * 0.95,
          0,
          W * 0.3,
          H * 0.95,
          Math.max(W, H) * 0.7,
        );
        g.addColorStop(0, "rgba(140,140,140,.22)");
        g.addColorStop(1, "rgba(140,140,140,0)");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, W, H);
      }
      const u = Math.min(W, H),
        cx = W / 2,
        cy = H / 2,
        Ro = u * s.size,
        n = s.lines;
      const gain = (Ro * 0.5 * s.sens) / (1 + (n - 1) * 0.35);
      for (let j = n - 1; j >= 0; j--) {
        const k = n > 1 ? j / (n - 1) : 0;
        let lvl = 0;
        for (let i = 0; i < M; i++) lvl += vals[j][i];
        lvl /= M;
        const target = s.openring
          ? s.minarc +
          (1 - s.minarc) * Math.min(1, lvl * 3.2 * (s["ls" + j] || 0))
          : 1;
        fr[j] = lerp(fr[j], target, target > fr[j] ? 0.25 : 0.07);
        curve(
          cx,
          cy,
          vals[j],
          rot + j * 0.4,
          Ro * (0.36 + (0.34 * j) / n),
          gain * s["ls" + j],
          mix(s.c1, s.c2, k),
          s.width * dpr,
          s.glow * dpr,
          fr[j],
        );
      }
    };
    raf = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      if (typeof unsub === "function") unsub();
    };
  }, []);

  return (
    <div
      ref={wrap}
      className="fixed inset-0 overflow-hidden [.board-widget-frame_&]:absolute"
    >
      <canvas ref={cv} className="absolute inset-0 block size-full" />
    </div>
  );
};

export default PolarViz;
