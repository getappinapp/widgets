import { useState, useEffect, useRef, useCallback } from "appinapp-react";
import { Volume2, VolumeX, Sun, Keyboard } from "appinapp-icons";
import { onChange, setValue } from "appinapp-hud";
import Scritto from "appinapp-animations";

const HIDE_DELAY = 1500;

const iconClass = "size-4 shrink-0";

const icons = {
  volume: <Volume2 className={iconClass} strokeWidth={2.4} />,
  muted: <VolumeX className={iconClass} strokeWidth={2.4} />,
  brightness: <Sun className={iconClass} strokeWidth={2.4} />,
  keyboardBrightness: <Keyboard className={iconClass} strokeWidth={2.4} />,
};

const CustomHud = () => {
  const [state, setState] = useState(null);
  const [sliderValue, setSliderValue] = useState(50);
  const [selectedKind, setSelectedKind] = useState("volume");
  const [visible, setVisible] = useState(false);
  const hideTimerRef = useRef(null);
  const trackRef = useRef(null);
  const draggingRef = useRef(false);

  const showAndAutoHide = useCallback(() => {
    setVisible(true);
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    hideTimerRef.current = setTimeout(() => {
      if (!draggingRef.current) setVisible(false);
    }, HIDE_DELAY);
  }, []);

  useEffect(() => {
    const unsub = onChange((newState) => {
      setState(newState);
      setSliderValue(Math.round(newState.value));
      setSelectedKind(newState.kind);
      showAndAutoHide();
    });
    return unsub;
  }, [showAndAutoHide]);

  useEffect(() => {
    return () => {
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    };
  }, []);

  const applyValue = async (val) => {
    setSliderValue(val);
    try {
      await setValue(val, selectedKind);
      showAndAutoHide();
    } catch (e) {
      console.error("[hud-demo] setValue failed:", e);
    }
  };

  const valueFromPointer = (e) => {
    const rect = trackRef.current.getBoundingClientRect();
    const ratio = (e.clientX - rect.left) / rect.width;
    return Math.round(Math.min(1, Math.max(0, ratio)) * 100);
  };

  const onPointerDown = (e) => {
    draggingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    applyValue(valueFromPointer(e));
  };
  const onPointerMove = (e) => {
    if (draggingRef.current) applyValue(valueFromPointer(e));
  };
  const onPointerUp = () => {
    draggingRef.current = false;
    showAndAutoHide();
  };

  const displayState = state || { kind: selectedKind, value: sliderValue, muted: false };
  const muted = displayState.kind === "volume" && displayState.muted;
  const shown = muted ? 0 : Math.round(sliderValue);
  const iconKey = muted ? "muted" : displayState.kind;

  return (
    <div
      className={`flex h-full w-full items-center justify-center font-sans transition-opacity duration-200 ${visible ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
    >
      <div
        ref={trackRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        className="relative h-[60px] w-[200px] cursor-pointer touch-none select-none overflow-hidden rounded-full bg-white/10 p-[5px] shadow-[inset_1px_1px_0_0_rgba(255,255,255,0.25),inset_-1px_-1px_0_0_rgba(255,255,255,0.15)] backdrop-blur-[25.3px]"
      >
        {/* fill: real % width, clipped by the track's curve so it just slides away at 0 */}
        <div className="absolute inset-[5px] overflow-hidden rounded-full">
          <div
            className="h-full rounded-r-[14px] bg-white/20 transition-[width] duration-150 ease-out"
            style={{ width: `${shown}%` }}
          />
        </div>

        {/* icon + number always visible on top of the track */}
        <div className="pointer-events-none absolute inset-[5px] flex items-center gap-3 pl-5 text-white/90">
          {icons[iconKey] ?? icons.volume}
          <Scritto value={shown} className={'text-[15px] font-semibold tabular-nums tracking-tight text-white/85'} />
        </div>
      </div>
    </div>
  );
};

export default CustomHud;