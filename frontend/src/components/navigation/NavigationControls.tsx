import { Play, Pause, Square, RotateCcw, Shuffle } from "lucide-react";
import { Button } from "../ui";

export type NavState = "idle" | "active" | "paused";

export default function NavigationControls({
  state,
  source,
  onStart,
  onPause,
  onResume,
  onEnd,
  onWrongTurn,
}: {
  state: NavState;
  source: "gps" | "simulated";
  onStart: () => void;
  onPause: () => void;
  onResume: () => void;
  onEnd: () => void;
  onWrongTurn?: () => void;
}) {
  if (state === "idle") {
    return (
      <Button className="w-full bg-green-600 hover:bg-green-700" onClick={onStart}>
        <Play className="h-4 w-4" />
        {source === "simulated" ? "Start Simulated Trip" : "Start Trip"}
      </Button>
    );
  }
  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        {state === "active" ? (
          <Button variant="outline" className="flex-1" onClick={onPause}>
            <Pause className="h-4 w-4" /> Pause
          </Button>
        ) : (
          <Button className="flex-1 bg-green-600 hover:bg-green-700" onClick={onResume}>
            <RotateCcw className="h-4 w-4" /> Resume
          </Button>
        )}
        <Button
          variant="outline"
          className="flex-1 border-red-200 text-red-600 hover:bg-red-50"
          onClick={onEnd}
        >
          <Square className="h-4 w-4" /> End Trip
        </Button>
      </div>
      {/* Demo: simulate a wrong turn so the app reroutes to the correct path */}
      {source === "simulated" && state === "active" && onWrongTurn && (
        <Button
          variant="outline"
          className="w-full border-amber-300 text-amber-600 hover:bg-amber-50"
          onClick={onWrongTurn}
        >
          <Shuffle className="h-4 w-4" /> Simulate wrong turn
        </Button>
      )}
    </div>
  );
}
