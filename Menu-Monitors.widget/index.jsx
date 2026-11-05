import { useState, useEffect, useRef } from "appinapp-react";

const BLUE = "#6ccbff";
const YELLOW = "#FFD500";
const RED = "#f74a4a";

const COMMAND = `
cpu=$(top -l 2 -n 0 -s 1 | grep "CPU usage" | tail -1 | awk '{gsub("%","",$7); printf "%.0f", 100-$7}');
gpu=$(ioreg -r -d 1 -w 0 -c IOAccelerator | grep -o '"Device Utilization %"=[0-9]*' | head -1 | cut -d= -f2);
ram=$(memory_pressure | awk '/free percentage/ {gsub("%","",$5); print 100-$5}');
echo "\${cpu:-0} \${gpu:-0} \${ram:-0}"
`;

const METERS = ["CPU", "GPU", "RAM"];

const clamp = (n) => (isNaN(n) ? 0 : Math.max(0, Math.min(100, n)));

const colorFor = (value) => {
  if (value > 90) return RED;
  if (value > 50) return YELLOW;
  return BLUE;
};

const Meter = ({ label, value }) => (
  <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
    <div
      style={{
        height: 26,
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        alignItems: "center",
        color: "#fff",
        fontSize: 10.5,
        fontWeight: 900,
        lineHeight: "9px",
      }}
    >
      {label.split("").map((l, i) => (
        <span key={i}>{l}</span>
      ))}
    </div>
    <div
      style={{
        boxSizing: "border-box",
        width: 15,
        height: 26,
        border: "1.7px solid #fff",
        borderRadius: 4,
        padding: 2,
        display: "flex",
        alignItems: "flex-end",
      }}
    >
      <div
        style={{
          width: "100%",
          height: value + "%",
          minHeight: 4,
          borderRadius: 2,
          background: colorFor(value),
          transition:
            "height 0.6s cubic-bezier(0.3, 0.7, 0.2, 1), background 0.4s ease",
        }}
      />
    </div>
  </div>
);

const SystemMeters = ({ run }) => {
  const [values, setValues] = useState([0, 0, 0]);
  const busy = useRef(false);

  useEffect(() => {
    try {
      document.body.style.margin = "0";
      document.body.style.background = "transparent";
      document.body.style.overflow = "hidden";
    } catch (e) {}
  }, []);

  useEffect(() => {
    let alive = true;
    const poll = async () => {
      if (busy.current) return;
      busy.current = true;
      try {
        const out = await run(COMMAND);
        const nums = out
          .trim()
          .split(/\s+/)
          .map((v) => clamp(parseFloat(v)));
        if (alive && nums.length >= 3) setValues(nums.slice(0, 3));
      } catch (e) {
        // keep last values on failure
      } finally {
        busy.current = false;
      }
    };
    poll();
    const id = setInterval(poll, 2000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);

  return (
    <div
      style={{
        boxSizing: "border-box",
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-around",
        fontFamily:
          '-apple-system, "SF Pro Rounded", "SF Pro Display", "Helvetica Neue", sans-serif',
        userSelect: "none",
        WebkitUserSelect: "none",
      }}
    >
      {METERS.map((label, i) => (
        <Meter key={label} label={label} value={values[i]} />
      ))}
    </div>
  );
};

export default SystemMeters;