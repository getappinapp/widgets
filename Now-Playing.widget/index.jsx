import { useState, useEffect, useRef } from "appinapp-react";
import { Play, Pause, SkipForward } from "appinapp-icons";
// NOTE: appinapp-music is imported dynamically (see Player): app builds
// predating the music feature lack both the module and the backend
// commands, and a static import would crash the widget on them.

const MARQUEE_MIN_CHARS = 12; // animate titles longer than this
const MARQUEE_HOLD_MS = 1600; // pause at each end
const MARQUEE_SPEED = 30; // px/s
const MARQUEE_MIN_MS = 900; // shortest slide
const MARQUEE_REPEAT_MS = 60000; // run the marquee again after this long

const ROW_H = 29;
const ROW_W = 165;
const CONTROLS_W = 46; // fixed play/next area on the right

const placeholder =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 70 70'><rect width='70' height='70' fill='#2a2a2a'/><path d='M44 18v26.5a7 7 0 1 1-3-5.7V25l-14 3v19.5a7 7 0 1 1-3-5.7V24z' fill='#777'/></svg>`,
  );

/* ---------- colour extraction (active row tints the pill) ---------- */
const rgbToHsl = ([r, g, b]) => {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b),
    min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return [h * 60, s, l];
};

const hslToRgb = (h, s, l) => {
  h = ((h % 360) + 360) % 360;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => {
    const k = (n + h / 30) % 12;
    return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return [f(0), f(8), f(4)].map((v) => Math.round(v * 255));
};

const dist2 = (a, b) =>
  2 * (a[0] - b[0]) ** 2 + 4 * (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;

function kMeans(samples, k = 6, iters = 10) {
  if (!samples.length) return [];
  k = Math.min(k, samples.length);
  let cents = [samples[Math.floor(Math.random() * samples.length)].slice()];
  while (cents.length < k) {
    const d = samples.map((s) => Math.min(...cents.map((c) => dist2(s, c))));
    const sum = d.reduce((a, b) => a + b, 0);
    if (sum === 0) {
      cents.push(samples[Math.floor(Math.random() * samples.length)].slice());
      continue;
    }
    let r = Math.random() * sum,
      i = 0;
    for (; i < d.length; i++) {
      r -= d[i];
      if (r <= 0) break;
    }
    cents.push(samples[Math.min(i, samples.length - 1)].slice());
  }
  const assign = new Array(samples.length).fill(0);
  for (let it = 0; it < iters; it++) {
    let changed = false;
    for (let i = 0; i < samples.length; i++) {
      let bk = 0,
        bd = Infinity;
      for (let c = 0; c < cents.length; c++) {
        const d = dist2(samples[i], cents[c]);
        if (d < bd) {
          bd = d;
          bk = c;
        }
      }
      if (assign[i] !== bk) changed = true;
      assign[i] = bk;
    }
    if (!changed && it > 0) break;
    const sums = cents.map(() => [0, 0, 0, 0]);
    samples.forEach((s, i) => {
      const a = sums[assign[i]];
      a[0] += s[0];
      a[1] += s[1];
      a[2] += s[2];
      a[3]++;
    });
    cents = cents.map((c, i) =>
      sums[i][3]
        ? [
          Math.round(sums[i][0] / sums[i][3]),
          Math.round(sums[i][1] / sums[i][3]),
          Math.round(sums[i][2] / sums[i][3]),
        ]
        : c,
    );
  }
  const w = cents.map(() => 0);
  assign.forEach((a) => w[a]++);
  return cents
    .map((rgb, i) => ({ rgb, weight: w[i] / samples.length }))
    .filter((c) => c.weight > 0)
    .sort((a, b) => b.weight - a.weight);
}

function applyColors(img, root) {
  const set = (bg, accent, text) => {
    const s = root?.style ?? document.documentElement.style;
    s.setProperty("--background", bg.join(","));
    s.setProperty("--accent", accent.join(","));
    s.setProperty("--text", text.join(","));
  };
  const WHITE = [255, 255, 255];
  try {
    const size = 60;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, size, size);
    const { data } = ctx.getImageData(0, 0, size, size);
    const samples = [];
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i],
        g = data[i + 1],
        b = data[i + 2];
      if (data[i + 3] < 200) continue;
      if (r < 12 && g < 12 && b < 12) continue;
      if (r > 248 && g > 248 && b > 248) continue;
      samples.push([r, g, b]);
    }
    const palette = kMeans(samples);
    if (!palette.length) return set([23, 23, 23], [170, 170, 170], WHITE);

    // pick the colour that is both common and colourful (ignore near black/white)
    let best = null,
      bestScore = -Infinity;
    for (const { rgb, weight } of palette) {
      const [, s, l] = rgbToHsl(rgb);
      const usable = l > 0.08 && l < 0.92 ? 1 : 0.3;
      const score = weight * (0.35 + s) * usable;
      if (score > bestScore) {
        bestScore = score;
        best = rgb;
      }
    }

    const [h, s] = rgbToHsl(best);
    const bg = hslToRgb(h, Math.min(0.8, s * 1.25), 0.19); // dark, tinted
    const accent = hslToRgb(h, Math.min(0.65, s * 0.8), 0.72); // light tint, same hue
    set(bg, accent, WHITE);
  } catch (e) {
    set([23, 23, 23], [170, 170, 170], WHITE);
  }
}

const resetColors = (root) => {
  const s = root?.style ?? document.documentElement.style;
  s.setProperty("--background", "23,23,23");
  s.setProperty("--accent", "150,150,150");
  s.setProperty("--text", "255,255,255");
};

const rowKey = (p) => p.bundleIdentifier || `pid:${p.processIdentifier}`;
// track identity inside one app row (artwork is per track, rows are per app)
const trackId = (row) => row.uniqueIdentifier || row.title || "";
/* ---------- one player row (own marquee state) ---------- */
const Row = ({ row, artSrc }) => {
  const [shift, setShift] = useState({ x: 0, ms: 0, phase: 0 }); // phase: 0 start, 1 moving, 2 end
  const titleBoxRef = useRef(null);
  const titleTextRef = useRef(null);
  const title = row.title || "Unknown title";

  // title marquee: slide out and back once, rest for a minute, repeat (long titles only)
  useEffect(() => {
    setShift({ x: 0, ms: 0, phase: 0 });
    if (title.length <= MARQUEE_MIN_CHARS) return;
    let alive = true;
    const timers = [];
    const wait = (fn, ms) => timers.push(setTimeout(() => alive && fn(), ms));
    const raf = requestAnimationFrame(() => {
      const box = titleBoxRef.current;
      const text = titleTextRef.current;
      if (!alive || !box || !text) return;
      const dist = Math.ceil(text.offsetWidth - box.clientWidth);
      if (dist <= 2) return;
      const ms = Math.max(MARQUEE_MIN_MS, (dist / MARQUEE_SPEED) * 1000);

      const forward = () => {
        setShift({ x: -dist, ms, phase: 1 });
        wait(() => {
          setShift({ x: -dist, ms: 0, phase: 2 });
          wait(back, MARQUEE_HOLD_MS);
        }, ms);
      };
      const back = () => {
        setShift({ x: 0, ms, phase: 1 });
        wait(() => {
          setShift({ x: 0, ms: 0, phase: 0 });
          wait(forward, MARQUEE_REPEAT_MS);
        }, ms);
      };
      wait(forward, MARQUEE_HOLD_MS);
    });
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      timers.forEach(clearTimeout);
    };
  }, [title]);

  const animated = title.length > MARQUEE_MIN_CHARS;
  const fadeL = shift.phase !== 0;
  const fadeR = shift.phase !== 2;
  const mask = animated
    ? `linear-gradient(to right, ${fadeL ? "transparent, black 10px" : "black 0"}, ${fadeR ? "black calc(100% - 12px), transparent" : "black 100%"})`
    : "none";


  return (
    <div
      style={{
        flex: "none",
        display: "flex",
        alignItems: "center",
        gap: 7,
        height: ROW_H,
        width: ROW_W - CONTROLS_W,
        boxSizing: "border-box",
        padding: "0 0 0 4px",
        scrollSnapAlign: "start",
        scrollSnapStop: "always",
        borderRadius: 10
      }}
    >
      <img
        src={artSrc}
        alt=""
        className="flex-none w-[21px] h-[21px] rounded-[6px] object-cover border-[1px] border-[#ffffff15]"
      />

      <div className="flex-1 min-w-0 leading-[1.1]">
        <div
          ref={titleBoxRef}
          className="overflow-hidden whitespace-nowrap"
          style={{
            textOverflow: animated ? "clip" : "ellipsis",
            WebkitMaskImage: mask,
            maskImage: mask,
            color: "rgb(var(--text, 255,255,255))",
            fontSize: 11,
            fontWeight: 500,
          }}
        >
          <span
            ref={titleTextRef}
            className="inline-block will-change-[transform]"
            style={{
              transform: `translateX(${shift.x}px)`,
              transition: shift.ms
                ? `transform ${shift.ms}ms ease-in-out`
                : "none",
            }}
          >
            {title}
          </span>
        </div>
        <div
          className="whitespace-nowrap overflow-hidden text-ellipsis transition-colors duration-500"
          style={{
            color: "rgb(var(--accent, 150,150,150))",
            fontSize: 8,
            fontWeight: 400,
            letterSpacing: 0.2,
          }}
        >
          {row.artist || row.appName || ""}
        </div>
      </div>
    </div>
  );
};
const Controls = ({ row, music }) => {
  const playing = !!row?.playing;
  const id = row?.bundleIdentifier; // target the shown player
  // Only the slot owner and scriptable background players (Spotify,
  // Music — see script_for_command in commands/music.rs) respond to
  // commands; other rows refuse in the backend. No visual dimming: every
  // row renders at full opacity.
  const scriptable = ["com.spotify.client", "com.apple.Music"];
  const enabled =
    !!music && (!!row?.active || scriptable.includes(row?.bundleIdentifier));

  return (
    <div
      className="flex-none w-[46px] h-[29px] box-border flex items-center justify-end gap-1 pr-1"
    >
      <div
        onClick={enabled ? () => music.togglePlayPause(id) : undefined}
        className="flex-none w-[18px] h-[18px] rounded-full flex items-center justify-center cursor-in-pointer"
        style={{
          background: "rgb(var(--text, 255,255,255))",
          cursor: enabled ? "pointer" : "default",
        }}
      >
        {playing ? (
          <Pause
            size={11}
            fill="rgb(var(--background, 23,23,23))"
            stroke="none"
            style={{ pointerEvents: "none" }}
          />
        ) : (
          <Play
            size={9}
            fill="rgb(var(--background, 23,23,23))"
            stroke="none"
            style={{ pointerEvents: "none", marginLeft: 1 }}
          />
        )}
      </div>

      <div
        onClick={enabled ? () => music.next(id) : undefined}
        className="flex-none w-[22px] h-[22px] flex items-center justify-center cursor-in-pointer"
        style={{ cursor: enabled ? "pointer" : "default" }}
      >
        <SkipForward
          size={15}
          fill="rgb(var(--accent, 150,150,150))"
          stroke="rgb(var(--accent, 150,150,150))"
          style={{
            pointerEvents: "none",
            transition: "fill 0.5s, stroke 0.5s",
          }}
        />
      </div>
    </div>
  );
};

/* ---------- widget ---------- */
const Player = () => {
  const [players, setPlayers] = useState([]);
  const [arts, setArts] = useState({});
  // music API module (null until the dynamic import resolves) + support
  // flag: false on app builds predating the music feature.
  const [music, setMusic] = useState(null);
  const [supported, setSupported] = useState(null);
  const scrollerRef = useRef(null);
  const rootRef = useRef(null);
  const lastTrack = useRef({});

  const apply = (list) => {
    const rows = Array.isArray(list) ? list : [];
    setPlayers(rows);
    setArts((prev) => {
      let changed = false;
      const nextArts = { ...prev };
      for (const row of rows) {
        const key = rowKey(row);
        const tid = trackId(row);
        const url = row.artwork?.dataUrl;
        if (lastTrack.current[key] !== tid) {
          // new track in this row: take fresh art, or clear so a
          // coverless track never keeps the previous cover (falls
          // back to the app icon via artFor).
          lastTrack.current[key] = tid;
          if ((nextArts[key] || "") !== (url || "")) {
            nextArts[key] = url || "";
            changed = true;
          }
        } else if (url && nextArts[key] !== url) {
          nextArts[key] = url;
          changed = true;
        }
      }
      const keys = new Set(rows.map(rowKey));
      for (const k of Object.keys(nextArts)) {
        if (!keys.has(k)) {
          delete nextArts[k];
          changed = true;
        }
      }
      for (const k of Object.keys(lastTrack.current)) {
        if (!keys.has(k)) delete lastTrack.current[k];
      }
      return changed ? nextArts : prev;
    });
    if (rows.length === 0) resetColors(rootRef.current);
  };

  useEffect(() => {
    let alive = true;
    // Dynamic import: old app builds have neither this module nor the
    // backend commands — fall back to the idle pill instead of crashing.
    import("appinapp-music").then(
      (m) => {
        if (!alive) return;
        setMusic(m);
        setSupported(true);
      },
      () => {
        if (alive) setSupported(false);
      },
    );
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!music) return;
    let alive = true;
    music.getPlayers().then((snapshot) => {
      if (alive && snapshot) apply(snapshot);
    });
    return music.onPlayers((update) => {
      if (alive) apply(update);
    });
  }, [music]);
  const artFor = (row) => arts[rowKey(row)] || row.icon || placeholder;

  // which row is currently in view (updated while scrolling)
  const [visibleIndex, setVisibleIndex] = useState(0);
  const rafRef = useRef(0);

  const onScroll = () => {
    cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      const el = scrollerRef.current;
      if (!el) return;
      const i = Math.round(el.scrollTop / ROW_H);
      setVisibleIndex((prev) => (prev === i ? prev : i));
    });
  };

  useEffect(() => () => cancelAnimationFrame(rafRef.current), []);

  // keep index valid if players come and go
  const safeIndex = Math.min(visibleIndex, Math.max(players.length - 1, 0));
  const shownRow = players[safeIndex] || null;
  const shownArt = shownRow ? artFor(shownRow) : null;

  // tint the pill from the SHOWN row's art
  useEffect(() => {
    if (!shownArt) return;
    const img = new Image();
    img.onload = () => applyColors(img, rootRef.current);
    img.onerror = () => resetColors(rootRef.current);
    img.src = shownArt;
  }, [shownArt]);

  // preferred row: a playing row first, else the slot owner (resumable),
  // else the top row. A paused slot owner must not pin the view while
  // another app is actually playing.
  const preferredIndex = (() => {
    const pi = players.findIndex((p) => p.playing);
    if (pi >= 0) return pi;
    const ai = players.findIndex((p) => p.active);
    return ai >= 0 ? ai : 0;
  })();
  const preferredKey = players[preferredIndex]
    ? rowKey(players[preferredIndex])
    : null;
  useEffect(() => {
    const el = scrollerRef.current;
    const idx = players.findIndex((p) => rowKey(p) === preferredKey);
    if (!el || idx < 0) return;
    el.scrollTo({ top: idx * ROW_H, behavior: "smooth" });
  }, [preferredKey]);

  // keep the manual-scroll index valid if players come and go
  useEffect(() => {
    setVisibleIndex((i) => Math.min(i, Math.max(players.length - 1, 0)));
  }, [players.length]);

  return (
    <div
      ref={rootRef}
      className="box-border w-[165px] h-[29px] flex items-center overflow-hidden rounded-[10px] border-[0.5px] border-[#ffffff50] font-sans text-white select-none -webkit-user-select-none transition-colors duration-500"
      style={{
        background: "rgb(var(--background, 23,23,23))",
        fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Text", sans-serif',
      }}
    >

      {players.length === 0 ? (
        <div
          className="flex items-center h-[29px] pl-1.5 pr-3 gap-2 font-sans text-[11px] font-medium"
          style={{ color: "rgb(var(--text, 255,255,255))" }}
        >
          <img
            src={placeholder}
            className="shrink-0 w-[21px] h-[21px] rounded-[6px] object-cover border border-[#ffffff15]"
          />
          <span className="flex-1 min-w-0 truncate text-center">
            {supported === false ? "Update the app" : "Nothing playing"}
          </span>
        </div>
      ) : (
        <>
          <div
            ref={scrollerRef}
            onScroll={onScroll}
            className="flex-none w-[119px] h-[29px] overflow-y-auto overflow-x-hidden snap-y mandatory overscroll-revert scrollbar-none touch-[pan-y]:scrolling-touch"
            style={{
              overflowY: players.length > 1 ? "auto" : "hidden",
            }}
          >
            {players.map((row) => (
              <Row key={rowKey(row)} row={row} artSrc={artFor(row)} />
            ))}
          </div>

          <Controls row={shownRow} music={music} />
        </>
      )}
    </div>
  );
};

export default Player;
