import { useEffect, useMemo, useRef, useState } from "react";
import { motion, useDragControls, useMotionValue, animate } from "framer-motion";

// Module-level constant so the default keeps a stable reference across renders.
// (A fresh array each render made snapYs recompute and the re-apply effect fire
// on every render — which fought the drag while the map/truck re-rendered.)
const DEFAULT_SNAPS = [0.9, 0.5, 0.16];

/**
 * Google-Maps / Ola-style draggable bottom sheet (mobile).
 *
 * Starts as a small peek (map + search stay visible) and snaps between peek,
 * half, and full. A pinned ``header`` (the section tabs) stays fixed just under
 * the drag handle and can scroll horizontally on its own, while ``children``
 * scroll vertically beneath it. Tapping the handle toggles collapse/expand, and
 * ``expandSignal`` lets the parent pop the sheet open (e.g. when routes load).
 *
 * ``snaps`` are fractions of the viewport the sheet OCCUPIES, largest first.
 */
export default function BottomSheet({
  children,
  header,
  snaps = DEFAULT_SNAPS,
  initial = 2,
  onSnapChange,
  expandSignal = 0,
  collapseSignal = 0,
}: {
  children: React.ReactNode;
  header?: React.ReactNode;
  snaps?: number[];
  initial?: number;
  onSnapChange?: (expanded: boolean) => void;
  expandSignal?: number;
  collapseSignal?: number;
}) {
  const [vh, setVh] = useState(() => (typeof window !== "undefined" ? window.innerHeight : 800));
  useEffect(() => {
    const onResize = () => setVh(window.innerHeight);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const sheetH = snaps[0] * vh; // tallest occupancy = physical sheet height
  const snapYs = useMemo(() => snaps.map((s) => sheetH - s * vh), [snaps, sheetH, vh]);
  const lastIdx = snaps.length - 1; // the collapsed "peek" snap

  const y = useMotionValue(snapYs[initial] ?? 0);
  const controls = useDragControls();
  const idxRef = useRef(initial);

  const report = (i: number) => onSnapChange?.(i !== lastIdx);

  const snapTo = (i: number) => {
    const clamped = Math.max(0, Math.min(lastIdx, i));
    idxRef.current = clamped;
    animate(y, snapYs[clamped], { type: "spring", stiffness: 420, damping: 40 });
    report(clamped);
  };

  // Re-apply the current snap when the viewport height changes, and report once.
  useEffect(() => {
    animate(y, snapYs[idxRef.current] ?? 0, { type: "spring", stiffness: 420, damping: 40 });
    report(idxRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snapYs]);

  // Parent asked to pop the sheet open (don't collapse an already-open sheet).
  useEffect(() => {
    if (expandSignal > 0 && idxRef.current === lastIdx) snapTo(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expandSignal]);

  // Parent asked to collapse the sheet (e.g. navigation started → reveal the map).
  useEffect(() => {
    if (collapseSignal > 0) snapTo(lastIdx);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [collapseSignal]);

  const settle = (velocity: number) => {
    const current = y.get() + velocity * 0.12; // project with a little momentum
    let best = 0;
    let bestDist = Infinity;
    snapYs.forEach((sy, i) => {
      const d = Math.abs(sy - current);
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    });
    idxRef.current = best;
    animate(y, snapYs[best], { type: "spring", stiffness: 420, damping: 40 });
    report(best);
  };

  // Tap the handle: collapse if open, open to half if peeking.
  const toggle = () => snapTo(idxRef.current >= lastIdx ? 1 : lastIdx);

  return (
    <motion.div
      style={{ y, height: sheetH }}
      drag="y"
      dragListener={false}
      dragControls={controls}
      dragConstraints={{ top: snapYs[0], bottom: snapYs[lastIdx] }}
      dragElastic={0.04}
      onDragEnd={(_, info) => settle(info.velocity.y)}
      // Opaque (no backdrop-blur) so the sheet is a solid column with the map
      // page fully behind it, and dragging stays smooth (blur repaints every frame).
      className="pointer-events-auto absolute inset-x-0 bottom-0 z-[560] flex flex-col rounded-t-2xl border border-slate-700/60 bg-slate-900 shadow-2xl"
    >
      {/* Drag handle (also tappable to toggle). touch-none so dragging it never
          scrolls the page. A larger hit area makes it easy to grab. */}
      <div
        onPointerDown={(e) => controls.start(e)}
        onClick={toggle}
        className="flex shrink-0 cursor-grab touch-none flex-col items-center gap-1 pb-1.5 pt-2.5 active:cursor-grabbing"
      >
        <div className="h-1.5 w-12 rounded-full bg-slate-500" />
      </div>

      {/* Pinned header (section tabs) — scrolls horizontally on its own. Tapping a
          tab while peeking also opens the sheet so its content is visible. */}
      {header && (
        <div
          className="shrink-0 px-3 pb-1"
          onClickCapture={() => {
            if (idxRef.current >= lastIdx) snapTo(1);
          }}
        >
          {header}
        </div>
      )}

      {/* Scrolling body. pan-y keeps vertical scroll smooth without fighting the drag. */}
      <div
        className="scroll-thin min-h-0 flex-1 overflow-y-auto px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
        style={{ touchAction: "pan-y" }}
      >
        {children}
      </div>
    </motion.div>
  );
}
