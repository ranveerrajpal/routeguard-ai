import { motion, AnimatePresence } from "framer-motion";
import {
  LocateFixed,
  Plus,
  Minus,
  Compass,
  Navigation,
  Box,
  Square,
  Layers,
  CloudRain,
  MapPin,
} from "lucide-react";

interface Props {
  following: boolean;
  orientation: "north" | "heading";
  is3D: boolean;
  showHeatmap: boolean;
  showCheckpoints: boolean;
  onRecenter: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onToggleOrientation: () => void;
  onTogglePitch: () => void;
  onToggleHeatmap: () => void;
  onToggleCheckpoints: () => void;
}

function Ctl({
  onClick,
  active,
  title,
  children,
}: {
  onClick: () => void;
  active?: boolean;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      title={title}
      className={`flex h-10 w-10 items-center justify-center rounded-xl border shadow-card backdrop-blur transition-colors ${
        active
          ? "border-navy bg-navy text-white"
          : "border-slate-200 bg-white/95 text-slate-600 hover:bg-slate-50"
      }`}
    >
      {children}
    </button>
  );
}

export default function MapControls(props: Props) {
  return (
    <div className="flex flex-col items-end gap-2">
      <AnimatePresence>
        {!props.following && (
          <motion.button
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.8 }}
            onClick={props.onRecenter}
            className="flex items-center gap-1.5 rounded-full bg-navy px-3.5 py-2 text-xs font-semibold text-white shadow-lg"
          >
            <LocateFixed className="h-4 w-4" /> Recenter
          </motion.button>
        )}
      </AnimatePresence>

      <div className="flex flex-col gap-1.5 rounded-2xl bg-white/70 p-1.5 shadow-card backdrop-blur">
        <Ctl onClick={props.onZoomIn} title="Zoom in">
          <Plus className="h-4 w-4" />
        </Ctl>
        <Ctl onClick={props.onZoomOut} title="Zoom out">
          <Minus className="h-4 w-4" />
        </Ctl>
        <Ctl
          onClick={props.onToggleOrientation}
          active={props.orientation === "heading"}
          title={props.orientation === "heading" ? "Heading-up (tap for North-up)" : "North-up (tap for Heading-up)"}
        >
          {props.orientation === "heading" ? (
            <Navigation className="h-4 w-4" />
          ) : (
            <Compass className="h-4 w-4" />
          )}
        </Ctl>
        <Ctl onClick={props.onTogglePitch} active={props.is3D} title="2D / 3D">
          {props.is3D ? <Box className="h-4 w-4" /> : <Square className="h-4 w-4" />}
        </Ctl>
      </div>

      <div className="flex flex-col gap-1.5 rounded-2xl bg-white/70 p-1.5 shadow-card backdrop-blur">
        <Ctl onClick={props.onToggleHeatmap} active={props.showHeatmap} title="Weather heatmap">
          <CloudRain className="h-4 w-4" />
        </Ctl>
        <Ctl
          onClick={props.onToggleCheckpoints}
          active={props.showCheckpoints}
          title="Weather checkpoints"
        >
          <MapPin className="h-4 w-4" />
        </Ctl>
      </div>
    </div>
  );
}

export const LayersIcon = Layers;
