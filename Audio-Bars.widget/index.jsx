import { useEffect, useRef } from "appinapp-react";
import { onAudioFrame } from "appinapp-audio";

const DEFAULTS = {
  barColor: "#ffffff",
  lineCount: 8,
  barWidth: 1,
  gap: 36,
  sensitivity: 5,
  defaultLinesHeight: 0,
  verticalPosition: 8,
  horizontalPosition: 50,
  doubleSidedY: false,
  doubleSidedX: true,
  useDifferenceBlend: true,
};

const FFT_N = 1024;
const FFT_GAIN = 10;
const START_BIN = 2;
const LOG_POWER = 1.5;
const APP_MAX = 300;
const APP_H = 400;
const SMOOTHING = 0.25;
const SNAP = 0.1;
const MIN_BAR = 4;

const num = (v, fallback) =>
  typeof v === "number" && Number.isFinite(v) ? v : fallback;

const REV = new Uint16Array(FFT_N);
for (let i = 0; i < FFT_N; i++) {
  let r = 0;
  for (let b = 0; b < 10; b++) r |= ((i >> b) & 1) << (9 - b);
  REV[i] = r;
}

const fftForward = (re, im) => {
  for (let i = 0; i < FFT_N; i++) {
    const j = REV[i];
    if (j > i) {
      const tr = re[i];
      re[i] = re[j];
      re[j] = tr;
      const ti = im[i];
      im[i] = im[j];
      im[j] = ti;
    }
  }
  for (let len = 2; len <= FFT_N; len *= 2) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    for (let i = 0; i < FFT_N; i += len) {
      let cwr = 1;
      let cwi = 0;
      for (let j = 0; j < len / 2; j++) {
        const a = i + j;
        const b = a + len / 2;
        const vr = re[b] * cwr - im[b] * cwi;
        const vi = re[b] * cwi + im[b] * cwr;
        re[b] = re[a] - vr;
        im[b] = im[a] - vi;
        re[a] += vr;
        im[a] += vi;
        const nwr = cwr * wr - cwi * wi;
        cwi = cwr * wi + cwi * wr;
        cwr = nwr;
      }
    }
  }
};

const AudioLines = ({ looks }) => {
  const wrapRef = useRef(null);
  const canvasRef = useRef(null);
  const ringRef = useRef(null);
  const freshRef = useRef(false);
  const cfg = useRef(null);

  cfg.current = {
    barColor: looks?.barColor ?? DEFAULTS.barColor,
    lineCount: num(looks?.lineCount, DEFAULTS.lineCount),
    barWidth: num(looks?.barWidth, DEFAULTS.barWidth),
    gap: num(looks?.gap ?? looks?.gapBetween ?? looks?.barGap, DEFAULTS.gap),
    sensitivity: num(looks?.sensitivity ?? looks?.multiplier, DEFAULTS.sensitivity),
    defaultLinesHeight: num(looks?.defaultLinesHeight, DEFAULTS.defaultLinesHeight),
    verticalPosition: num(looks?.verticalPosition ?? looks?.posY, DEFAULTS.verticalPosition),
    horizontalPosition: num(looks?.horizontalPosition ?? looks?.posX, DEFAULTS.horizontalPosition),
    doubleSidedY: looks?.doubleSidedY ?? looks?.isDoubleSidedY ?? looks?.isDoubleSided ?? DEFAULTS.doubleSidedY,
    doubleSidedX: looks?.doubleSidedX ?? looks?.isDoubleSidedX ?? DEFAULTS.doubleSidedX,
    useDifferenceBlend: looks?.useDifferenceBlend ?? DEFAULTS.useDifferenceBlend,
  };

  useEffect(() => {
    const ring = new Float32Array(FFT_N);
    ringRef.current = ring;
    const re = new Float32Array(FFT_N);
    const im = new Float32Array(FFT_N);
    const mags = new Float32Array(FFT_N / 2);

    const off = onAudioFrame((f) => {
      const w = f && f.waveform;
      if (w && w.length) {
        const n = Math.min(512, w.length);
        ring.copyWithin(0, n);
        for (let k = 0; k < n; k++) ring[FFT_N - n + k] = w[w.length - n + k];
        freshRef.current = true;
      }
    });

    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    let vals = [];
    let targets = [];
    let w = 0;
    let h = 0;
    let raf = 0;

    const resize = () => {
      const dpr = window.devicePixelRatio || 1;
      w = wrap.clientWidth;
      h = wrap.clientHeight;
      canvas.width = Math.max(1, Math.floor(w * dpr));
      canvas.height = Math.max(1, Math.floor(h * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);

    const computeMagnitudes = () => {
      re.set(ring);
      im.fill(0);
      fftForward(re, im);
      for (let k = 0; k < FFT_N / 2; k++) {
        mags[k] = Math.hypot(re[k], im[k]) * FFT_GAIN;
      }
      return mags;
    };

    const computeTargets = (magnitudes, count, multiplier) => {
      const out = new Array(count).fill(0);
      if (!magnitudes || !magnitudes.length || count <= 0) return out;
      const usefulCount = Math.min(magnitudes.length, 256) - START_BIN;
      for (let i = 0; i < count; i++) {
        const t = i / count;
        const binStart =
          START_BIN + Math.floor(Math.pow(t, LOG_POWER) * usefulCount);
        const binEnd = Math.max(
          binStart + 1,
          START_BIN +
            Math.floor(Math.pow((i + 1) / count, LOG_POWER) * usefulCount),
        );
        let sum = 0;
        let n = 0;
        for (let b = binStart; b < binEnd && b < magnitudes.length; b++) {
          sum += magnitudes[b];
          n++;
        }
        const avg = n > 0 ? sum / n : 0;
        const frequencyBoost = 1 + (i / count) * 4;
        out[i] = Math.min(APP_MAX, avg * multiplier * frequencyBoost);
      }
      return out;
    };

    const drawBar = (x, y, bw, bh, color, opacity) => {
      ctx.globalAlpha = opacity;
      ctx.fillStyle = color;
      ctx.shadowColor = "rgba(0,0,0,0.35)";
      ctx.shadowBlur = 3;
      ctx.shadowOffsetY = 1;
      if (bh <= 0) {
        ctx.globalAlpha = 1;
        ctx.shadowColor = "transparent";
        return;
      }
      if (typeof ctx.roundRect === "function") {
        ctx.beginPath();
        ctx.roundRect(x, y, bw, bh, bw / 2);
        ctx.fill();
      } else {
        ctx.fillRect(x, y, bw, bh);
      }
      ctx.globalAlpha = 1;
      ctx.shadowColor = "transparent";
    };

    const draw = () => {
      const c2 = cfg.current;
      const count = Math.max(1, Math.round(c2.lineCount));
      const side = Math.max(0, count - 1);
      const s = h / APP_H;
      const rest = Math.max(MIN_BAR, c2.defaultLinesHeight);

      if (vals.length !== side + 1) vals = new Array(side + 1).fill(0);
      if (targets.length !== side + 1) targets = new Array(side + 1).fill(0);

      if (freshRef.current) {
        freshRef.current = false;
        const px = computeTargets(computeMagnitudes(), side + 1, c2.sensitivity);
        for (let d = 0; d <= side; d++) targets[d] = px[d];
      }

      for (let d = 0; d <= side; d++) {
        const diff = targets[d] - vals[d];
        if (Math.abs(diff) > SNAP) vals[d] += diff * SMOOTHING;
        else vals[d] = targets[d];
      }

      ctx.clearRect(0, 0, w, h);
      ctx.globalCompositeOperation = c2.useDifferenceBlend
        ? "difference"
        : "source-over";
      const ax = w * (c2.horizontalPosition / 100);
      const ay = h * (1 - c2.verticalPosition / 100);
      const step = c2.barWidth + c2.gap;
      const bw = Math.max(1, c2.barWidth);

      const renderBar = (x, d) => {
        const mag = Math.max(MIN_BAR, rest + vals[d]);
        const opacity = Math.min(1, 0.8 + (mag / 200) * 0.2);
        const bh = Math.max(1, Math.round(mag * s));
        if (c2.doubleSidedY) {
          drawBar(x, Math.round(ay - bh / 2), bw, bh, c2.barColor, opacity);
        } else {
          drawBar(x, Math.round(ay - bh), bw, bh, c2.barColor, opacity);
        }
      };

      if (c2.doubleSidedX) {
        for (let i = -side; i <= side; i++) {
          renderBar(Math.round(ax + i * step - bw / 2), Math.abs(i));
        }
      } else {
        for (let i = 0; i <= side; i++) {
          renderBar(Math.round(ax + i * step - bw / 2), i);
        }
      }
      ctx.globalCompositeOperation = "source-over";

      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      off && off();
    };
  }, []);

  return (
    <div className="relative w-[800px] h-[200px] bg-transparent" ref={wrapRef}>
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full block" />
    </div>
  );
};

export default AudioLines;

export const looks = {
  barColor: { type: "color", label: "Bar color", default: "#ffffff" },
  lineCount: { type: "number", label: "Bar count", default: 8, min: 1, max: 64, step: 1 },
  barWidth: { type: "number", label: "Bar width", default: 1, min: 0.5, max: 8, step: 0.5 },
  gap: { type: "number", label: "Gap between bars", default: 36, min: 0, max: 200, step: 1 },
  sensitivity: { type: "number", label: "Sensitivity", default: 5, min: 0, max: 50, step: 0.5 },
  defaultLinesHeight: { type: "number", label: "Resting height", default: 0, min: 0, max: 100, step: 1 },
  verticalPosition: { type: "number", label: "Vertical position %", default: 8, min: 0, max: 100, step: 1 },
  horizontalPosition: { type: "number", label: "Horizontal position %", default: 50, min: 0, max: 100, step: 1 },
  doubleSidedY: { type: "checkbox", label: "Double sided Y", default: false },
  doubleSidedX: { type: "checkbox", label: "Double sided X", default: true },
  useDifferenceBlend: { type: "checkbox", label: "Difference blend", default: true },
};
