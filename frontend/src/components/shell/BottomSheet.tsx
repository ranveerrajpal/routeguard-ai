import { useEffect, useMemo, useRef, useState } from "react";
import { motion, useDragControls, useMotionValue, animate } from "framer-motion";

/**
 * Google-Maps / Ola-style draggable bottom sheet (mobile).
 * Snaps between collapsed (peek), half, and full. The handle drives the drag so
 * inner content scrolls independently. Desktop should render content directly
 * instead of using this component.
 *
 * ``snaps`` are fractions of the viewport the sheet OCCUPIES, largest first.
 */
export default function BottomSheet({
  children,
  snaps = [0.88, 0.5, 0.16],
  initial = 1,
}: {
  children: React.ReactNode;
  snaps?: number[];
  initial?: number;
}) {
  const [vh, setVh] = useState(() => (typeof window !== "undefined" ? window.innerHeight : 800));
  useEffect(() => {
    const onResize = () => setVh(window.innerHeight);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const sheetH = snaps[0] * vh; // tallest occupancy = physical sheet height
  // y offset (px) for each snap: how far the sheet is pushed down from full.
  const snapYs = useMemo(() => snaps.map((s) => sheetH - s * vh), [snaps, sheetH, vh]);

  const y = useMotionValue(snapYs[initial] ?? 0);
  const controls = useDragControls();
  const idxRef = useRef(initial);

  // Re-apply the current snap when the viewport height changes.
  useEffect(() => {
    animate(y, snapYs[idxRef.current] ?? 0, { type: "spring", stiffness: 420, damping: 40 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snapYs]);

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
  };

  return (
    <motion.div
      style={{ y, height: sheetH, touchAction: "none" }}
      drag="y"
      dragListener={false}
      dragControls={controls}
      dragConstraints={{ top: snapYs[0], bottom: snapYs[snapYs.length - 1] }}
      dragElastic={0.04}
      onDragEnd={(_, info) => settle(info.velocity.y)}
      className="pointer-events-auto absolute inset-x-0 bottom-0 z-[500] flex flex-col rounded-t-2xl border border-slate-700/60 bg-slate-900/90 shadow-2xl backdrop-blur"
    >
      <div
        onPointerDown={(e) => controls.start(e)}
        className="flex shrink-0 cursor-grab touch-none justify-center py-2.5 active:cursor-grabbing"
      >
        <div className="h-1.5 w-10 rounded-full bg-slate-600" />
      </div>
      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        {children}
      </div>
    </motion.div>
  );
}
