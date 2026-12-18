import { useState, useEffect, useRef, useMemo } from "appinapp-react";
import { Clock } from "appinapp-icons";

export const command = "osascript -l JavaScript events.js 0 0";

const FALLBACK = ["#ff2d78", "#6f9cf5", "#e87d8a", "#c85bd1", "#f0a35e", "#5fd0a5"];
const GAP = 7;

const startOfDay = (t) => {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};
const fmtTime = (t) => {
  const d = new Date(t);
  return d.getHours() + ":" + String(d.getMinutes()).padStart(2, "0");
};
const rgb = (hex) => {
  const h = (hex || "#888888").replace("#", "");
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) || 0);
};
const rgba = (hex, a, darkness = 0) => {
  const [r, g, b] = rgb(hex).map((v) => Math.round(v * (1 - darkness)));
  return `rgba(${r},${g},${b},${a})`;
};
const lighten = (hex, amt) => {
  const [r, g, b] = rgb(hex).map((v) => Math.round(v + (255 - v) * amt));
  return `rgb(${r},${g},${b})`;
};
const hashIdx = (s) => {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h % FALLBACK.length;
};

const Calendar = ({ output, error, looks }) => {
  const bodyRef = useRef(null);
  const [bodyH, setBodyH] = useState(0);

  // Measure the widget so cards can stretch or shrink to fit its height.
  useEffect(() => {
    const el = bodyRef.current;
    if (!el) return;
    setBodyH(el.clientHeight);
    const ro = new ResizeObserver(() => setBodyH(el.clientHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const base = useMemo(() => {
    try {
      return JSON.parse(output);
    } catch {
      return null;
    }
  }, [output]);

  const dayStart = startOfDay(Date.now());
  const dayEnd = dayStart + 86400000;

  const events = useMemo(() => {
    if (!base) return [];
    return base.events.filter((e) => e.start >= dayStart && e.start < dayEnd);
  }, [base, dayStart]);

  // Card sizes: compact cards (all-day or <=30 min) are fixed; timed cards are
  // proportional to duration. Find the largest scale that fits the widget.
  const layout = useMemo(() => {
    const compactH = Math.round(looks.size * 1.25 + 12);
    const minH = Math.round(looks.size * 2.7 + 14);
    const items = events.map((ev) => {
      const mins = Math.max(0, (ev.end - ev.start) / 60000);
      return { ev, mins, compact: ev.allDay || mins <= 30 };
    });
    const total = (s) =>
      items.reduce((sum, it) => sum + (it.compact ? compactH : Math.max(minH, it.mins * s)), 0) +
      Math.max(0, items.length - 1) * GAP;

    const avail = Math.max(0, bodyH - 2);
    let lo = 0.2, hi = 1.6;
    if (bodyH === 0 || total(lo) > avail) hi = lo;
    else if (total(hi) <= avail) lo = hi;
    else {
      for (let i = 0; i < 20; i++) {
        const mid = (lo + hi) / 2;
        if (total(mid) <= avail) lo = mid;
        else hi = mid;
      }
    }
    const scale = lo;
    return items.map((it) => ({
      ...it,
      h: it.compact ? compactH : Math.min(320, Math.max(minH, Math.floor(it.mins * scale))),
    }));
  }, [events, bodyH, looks.size]);

  return (
    <div
      className="cal widget-interactive w-full h-full flex flex-col select-none box-border"
      style={{ fontFamily: looks.font, fontSize: looks.size, "--r": looks.radius + "px" }}
    >
      <div className="cal-body flex-1 min-h-0 overflow-x-hidden overflow-y-auto scrollbar-none" ref={bodyRef}>
        <style>{`.cal-body::-webkit-scrollbar { display: none; }`}</style>
        <div className="cal-day flex flex-col gap-[7px]">
          {error && (
            <div className="cal-msg text-[rgba(255,255,255,0.55)] p-[12px_6px] leading-[1.4]">
              Can't read Calendar. Allow calendar access for Appinapp in System Settings → Privacy & Security → Calendars, then restart Appinapp.
            </div>
          )}
          {!error && !base && <div className="cal-msg text-[rgba(255,255,255,0.55)] p-[12px_6px] leading-[1.4]">Loading…</div>}
          {!error && base && events.length === 0 && <div className="cal-msg text-[rgba(255,255,255,0.55)] p-[12px_6px] leading-[1.4]">No events today</div>}
          {layout.map(({ ev, compact, h }, i) => {
            const color = ev.color || FALLBACK[hashIdx(ev.calendar || ev.name)];
            return (
              <div
                key={i}
                className={"cal-ev" + (compact ? " compact" : "") + " relative box-border flex-none overflow-hidden"}
                style={{
                  height: h,
                  background: rgba(color, looks.bgOpacity / 100, looks.darkness / 100),
                  color: lighten(color, compact ? 0.05 : 0.3),
                  "--accent": color,
                  borderRadius: looks.radius + "px",
                  padding: compact ? "5px 10px 5px 16px" : "6px 10px 8px 20px",
                }}
              >
                <div className="cal-name font-[500] whitespace-nowrap overflow-hidden text-ellipsis">{ev.name}</div>
                {!compact && (
                  <div className="cal-time flex items-center gap-2 opacity-95">
                    <Clock size={Math.round(looks.size * 1)} />
                    <span>
                      {fmtTime(ev.start)} - {fmtTime(ev.end)}
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default Calendar;

export const looks = {
  font: { type: "font", label: "Font", default: "system-ui" },
  size: { type: "number", label: "Font size", default: 17, min: 11, max: 28, step: 1 },
  radius: { type: "number", label: "Roundness", default: 9, min: 0, max: 24, step: 1 },
  bgOpacity: { type: "number", label: "Card tint (%)", default: 22, min: 5, max: 100, step: 1 },
  darkness: { type: "number", label: "Background darkness (%)", default: 35, min: 0, max: 100, step: 1 },
};

export const className = `
  .cal-ev::before {
    content: "";
    position: absolute;
    left: 6px;
    top: 6px;
    bottom: 6px;
    width: 4px;
    border-radius: 4px;
    background: var(--accent);
  }
  .cal-ev.compact .cal-name {
    font-weight: 600;
  }
`;