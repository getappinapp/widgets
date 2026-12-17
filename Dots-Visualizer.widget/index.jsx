import { useEffect, useRef } from "appinapp-react";
import { onAudioFrame } from "appinapp-audio";

/*
  DeltaFFT — port of the Rainmeter skin by killall-q.
  Shows the instantaneous change in the audio spectrum (Delta mode),
  or a peak-decay trail (Decay mode), as a linear bar row or a radial ring.
*/

const SRC = 64;
const ZERO = new Array(SRC).fill(0);

const rgba = (hex, a) => {
  let h = String(hex || "#ffffff").replace("#", "");
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  let n = parseInt(h.slice(0, 6), 16);
  if (Number.isNaN(n)) n = 0xffffff;
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};

// Resample the 64-bin spectrum to `count` bands.
const sample = (spec, count) => {
  const out = new Array(count);
  const len = spec.length;
  for (let i = 0; i < count; i++) {
    if (count <= len) {
      const a = Math.floor((i * len) / count);
      const b = Math.max(a + 1, Math.floor(((i + 1) * len) / count));
      let m = 0;
      for (let k = a; k < b && k < len; k++) if (spec[k] > m) m = spec[k];
      out[i] = m;
    } else {
      const p = count > 1 ? (i * (len - 1)) / (count - 1) : 0;
      const a = Math.floor(p);
      const b = Math.min(len - 1, a + 1);
      const t = p - a;
      out[i] = spec[a] * (1 - t) + spec[b] * t;
    }
  }
  return out;
};

const buildBands = (spec, n, mirror, reverse, gain) => {
  let v;
  if (mirror && n >= 2) {
    // Stereo-style layout: low frequencies meet in the middle.
    const half = Math.floor(n / 2);
    const h = sample(spec, half);
    v = new Array(n);
    for (let b = 0; b < n; b++) {
      v[b] = b < half ? h[half - 1 - b] : h[Math.min(half - 1, b - half)];
    }
  } else {
    v = sample(spec, n);
  }
  if (reverse) v.reverse();
  return v.map((x) => Math.min(1, Math.max(0, x * gain)));
};

const DeltaFFT = ({ looks }) => {
  const rootRef = useRef(null);
  const canvasRef = useRef(null);
  const looksRef = useRef(looks);
  const frameRef = useRef({ spectrum: ZERO, t: 0 });
  const sizeRef = useRef({ w: 0, h: 0, dpr: 1 });
  const stateRef = useRef({ n: 0, mode: "", d0: [], d1: [], d2: [] });

  looksRef.current = looks;

  useEffect(() => {
    const root = rootRef.current;
    const canvas = canvasRef.current;
    if (!root || !canvas) return;

    const resize = () => {
      const w = Math.max(1, root.clientWidth);
      const h = Math.max(1, root.clientHeight);
      const dpr = window.devicePixelRatio || 1;
      sizeRef.current = { w, h, dpr };
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = w + "px";
      canvas.style.height = h + "px";
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(root);

    const unsub = onAudioFrame((f) => {
      frameRef.current = { spectrum: f.spectrum, t: performance.now() };
    });

    let raf = 0;
    let last = performance.now();

    const draw = (now) => {
      raf = requestAnimationFrame(draw);
      const L = looksRef.current || {};
      const dt = Math.min(100, now - last);
      last = now;
      const k = dt / 16; // the original skin updates every 16 ms

      const ctx = canvas.getContext("2d");
      const { w, h, dpr } = sizeRef.current;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      const radial = L.shape === "Radial";
      const decayMode = L.mode === "Decay";
      const n = Math.max(2, Math.round(L.bands || 64));

      // Stale audio (paused / silent): feed zeros so bars fall back down.
      const fr = frameRef.current;
      const spec = now - fr.t > 150 ? ZERO : fr.spectrum;
      const vals = buildBands(spec, n, !!L.mirror, !!L.reverse, (L.sens ?? 60) / 50);

      // Geometry (in original skin pixels)
      let nw, nh, travel, barH = 0, minR = 0, arcH = 0;
      if (radial) {
        const maxR = Math.max(L.maxR || 120, (L.minR || 0) + 2);
        minR = Math.min(L.minR || 0, maxR - 1);
        arcH = L.arcH || 0;
        travel = Math.max(1, maxR - minR - arcH);
        nw = nh = maxR * 2;
      } else {
        const H = Math.max(2, L.height || 40);
        barH = Math.min(L.barH || 0, H - 1);
        travel = Math.max(1, H - barH);
        nw = ((L.barW || 3) + (L.barG || 0)) * n - (L.barG || 0);
        nh = H;
      }

      const scale = Math.min(w / nw, h / nh);
      const ox = (w - nw * scale) / 2;
      const oy = (h - nh * scale) / 2;
      ctx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * ox, dpr * oy);

      // Per-band state
      const st = stateRef.current;
      const key = `${n}`;
      if (st.n !== n || st.mode !== (decayMode ? "d" : "x") || st.key !== key) {
        st.n = n;
        st.key = key;
        st.mode = decayMode ? "d" : "x";
        st.d0 = new Array(n).fill(0);
        st.d1 = new Array(n).fill(0);
        st.d2 = new Array(n).fill(9);
      }

      const decay = (travel / Math.max(1, L.decay || 200)) * k;
      const c0 = rgba(L.color0, 1);
      const c1 = rgba(L.color1, (L.trail ?? 25) / 100);

      // Draw one segment spanning [lo, hi] (travel units)
      const seg = (b, lo, hi, color) => {
        ctx.fillStyle = color;
        if (!radial) {
          const bw = L.barW || 3;
          const x = b * (bw + (L.barG || 0));
          ctx.fillRect(x, travel - hi, bw, hi - lo + barH);
        } else {
          const cx = nw / 2;
          const cy = nh / 2;
          const rotA = ((L.sweepA ?? 366) + (L.arcG ?? 0)) / n;
          const a0 = ((L.startA ?? -90) + rotA * b) * (Math.PI / 180);
          const span = (rotA - (L.arcG ?? 0)) * (Math.PI / 180);
          const inner = minR + lo;
          const outer = minR + arcH + hi;
          if (L.solid) {
            if (span <= 0) return;
            ctx.beginPath();
            ctx.arc(cx, cy, outer, a0, a0 + span);
            ctx.arc(cx, cy, Math.max(0, inner), a0 + span, a0, true);
            ctx.closePath();
            ctx.fill();
          } else {
            ctx.strokeStyle = color;
            ctx.lineWidth = L.lineW || 4;
            ctx.beginPath();
            ctx.moveTo(cx + Math.cos(a0) * inner, cy + Math.sin(a0) * inner);
            ctx.lineTo(cx + Math.cos(a0) * outer, cy + Math.sin(a0) * outer);
            ctx.stroke();
          }
        }
      };

      for (let b = 0; b < n; b++) {
        const F = vals[b] * travel;
        if (decayMode) {
          st.d0[b] = Math.max(F, st.d0[b] - decay);
          st.d1[b] = st.d2[b] > 8 ? F : Math.min(F, st.d1[b] + decay);
          st.d2[b] = st.d1[b] === 0 ? st.d2[b] + k : 0;
          seg(b, st.d1[b], st.d0[b], c1);
          seg(b, F, F, c0);
        } else {
          const prev = st.d0[b];
          seg(b, Math.min(F, prev), Math.max(F, prev), c0);
          st.d0[b] = F;
        }
      }
    };

    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      unsub();
      ro.disconnect();
    };
  }, []);

  return (
    <div ref={rootRef} className="w-full h-full overflow-hidden">
      <canvas ref={canvasRef} className="block" />
    </div>
  );
};

export default DeltaFFT;

export const looks = {
  shape:   { type: "select", label: "Shape", default: "Linear", options: ["Linear", "Radial"] },
  mode:    { type: "select", label: "Mode", default: "Delta", options: ["Delta", "Decay"] },
  color0:  { type: "color",  label: "Color", default: "#ffffff" },
  color1:  { type: "color",  label: "Trail color (Decay)", default: "#ffffff" },
  trail:   { type: "number", label: "Trail opacity %", default: 25, min: 0, max: 100, step: 1 },
  sens:    { type: "number", label: "Sensitivity", default: 60, min: 0, max: 100, step: 10 },
  decay:   { type: "number", label: "Decay (Decay mode)", default: 200, min: 0, max: 1000, step: 100 },
  bands:   { type: "number", label: "Bands", default: 64, min: 4, max: 128, step: 1 },
  mirror:  { type: "checkbox", label: "Mirror (stereo-style)", default: false },
  reverse: { type: "checkbox", label: "Reverse order", default: false },

  height:  { type: "number", label: "Linear · Height", default: 40, min: 4, max: 300, step: 1 },
  barW:    { type: "number", label: "Linear · Bar width", default: 3, min: 1, max: 30, step: 1 },
  barH:    { type: "number", label: "Linear · Bar height", default: 2, min: 0, max: 30, step: 1 },
  barG:    { type: "number", label: "Linear · Bar gap", default: 2, min: 0, max: 30, step: 1 },

  minR:    { type: "number", label: "Radial · Inner radius", default: 60, min: 0, max: 400, step: 1 },
  maxR:    { type: "number", label: "Radial · Outer radius", default: 120, min: 10, max: 600, step: 1 },
  startA:  { type: "number", label: "Radial · Start angle", default: -90, min: -360, max: 360, step: 1 },
  sweepA:  { type: "number", label: "Radial · Sweep angle", default: 366, min: 1, max: 720, step: 1 },
  solid:   { type: "checkbox", label: "Radial · Solid arcs", default: true },
  lineW:   { type: "number", label: "Radial · Line width", default: 4, min: 1, max: 30, step: 1 },
  arcH:    { type: "number", label: "Radial · Arc height", default: 4, min: 0, max: 100, step: 1 },
  arcG:    { type: "number", label: "Radial · Arc gap", default: -12, min: -90, max: 90, step: 1 },
};