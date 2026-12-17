import { useState, useEffect, useRef } from "appinapp-react";
import { setWidth, setHeight } from "appinapp-window";
import { Sun, Moon, Cloud, CloudSun, CloudFog, CloudDrizzle, CloudRain, CloudSnow, CloudLightning } from "appinapp-icons";
import font from "./mono.ttf";

const DAYS = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];

// content proportions, relative to s (s = 300 at scale 1)
const BASE = 300;
const W = 0.6;   // content width
const H = 0.70;  // content height

// Open-Meteo WMO code -> icon
const weatherIcon = (code, isDay) => {
  if (code === 0) return isDay ? Sun : Moon;
  if (code <= 2) return CloudSun;
  if (code === 3) return Cloud;
  if (code <= 48) return CloudFog;
  if (code <= 57) return CloudDrizzle;
  if (code <= 67) return CloudRain;
  if (code <= 77) return CloudSnow;
  if (code <= 82) return CloudRain;
  if (code <= 86) return CloudSnow;
  return CloudLightning;
};

const MonoClock = ({ looks, run }) => {
  const [now, setNow] = useState(new Date());
  const [weather, setWeather] = useState(null);
  const [s, setS] = useState(BASE * looks.scale);
  const root = useRef(null);

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    // size the clock from the real box, so it always fits
    const ro = new ResizeObserver(([e]) => {
      const { width, height } = e.contentRect;
      if (width > 0 && height > 0) setS(Math.min(width / W, height / H));
    });
    ro.observe(root.current);
    return () => { clearInterval(id); ro.disconnect(); };
  }, []);

  // scale -> ask for a new box size
  useEffect(() => {
    setWidth(Math.round(BASE * W * looks.scale));
    setHeight(Math.round(BASE * H * looks.scale));
  }, [looks.scale]);

  useEffect(() => {
    if (!looks.weather) return;
    let alive = true;

    const load = async () => {
      try {
        const url = `https://api.open-meteo.com/v1/forecast?latitude=${looks.lat}&longitude=${looks.lon}&current=temperature_2m,weather_code,is_day`;
        const out = await run(`curl -s --max-time 10 "${url}"`);
        const d = JSON.parse(out);
        if (alive && d.current) setWeather({
          temp: Math.round(d.current.temperature_2m),
          code: d.current.weather_code,
          isDay: d.current.is_day === 1,
        });
      } catch (e) { /* keep previous value */ }
    };

    load();
    const id = setInterval(load, 15 * 60 * 1000);
    return () => { alive = false; clearInterval(id); };
  }, [looks.weather, looks.lat, looks.lon]);

  const pad = (n) => String(n).padStart(2, "0");
  const h = looks.hour24 ? now.getHours() : now.getHours() % 12 || 12;

  const digits = (color, marginTop) => ({
    width: "100%", textAlign: "center", marginTop,
    fontFamily: "MonoClock", fontSize: s * 0.397, lineHeight: 0.7,
    height: s * 0.397 * 0.7, flexShrink: 0, whiteSpace: "pre", color,
  });

  const Icon = weather ? weatherIcon(weather.code, weather.isDay) : null;
  const small = s * 0.06;

  return (
    <div ref={root} style={{
      display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "flex-start",
      width: "100%", height: "100%", margin: 0, padding: 0,
    }}>
      <style>{`
        @font-face { font-family: "MonoClock"; src: url(${font}) format("truetype"); }
      `}</style>

      <div style={digits(looks.hours, 0)} className="mb-3">{pad(h)}</div>
      <div style={digits(looks.minutes, s * 0.0201)}>{pad(now.getMinutes())}</div>

      {/* date + weather, one centered row */}
      <div style={{
        marginTop: s * 0.0371, display: "flex", alignItems: "center", justifyContent: "center",
        gap: s * 0.05, fontFamily: "system-ui", fontSize: small, lineHeight: 1,
        color: looks.date, fontWeight: "bold", whiteSpace: "nowrap",
      }}>
        <span>{DAYS[now.getDay()] + " " + now.getDate()}</span>
        {looks.weather && weather && (
          <span style={{ display: "flex", alignItems: "center", gap: s * 0.02 }}>
            <Icon size={small} color={looks.date} />
            <span>{weather.temp}°</span>
          </span>
        )}
      </div>
    </div>
  );
};

export default MonoClock;

export const looks = {
  hours: { type: "color", label: "Hours", default: "#eeeeee" },
  minutes: { type: "color", label: "Minutes", default: "#a0a0a0" },
  date: { type: "color", label: "Date", default: "#75767a" },
  scale: { type: "number", label: "Scale", default: 1, min: 0.5, max: 3, step: 0.05 },
  hour24: { type: "checkbox", label: "24-hour clock", default: true },
  weather: { type: "checkbox", label: "Show weather", default: false },
  lat: { type: "number", label: "Latitude", default: 41.31, min: -90, max: 90, step: 0.01 },
  lon: { type: "number", label: "Longitude", default: 69.28, min: -180, max: 180, step: 0.01 },
};