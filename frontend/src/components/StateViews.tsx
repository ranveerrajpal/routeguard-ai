import { Loader2, CloudOff, Compass } from "lucide-react";

export function LoadingState({ message }: { message?: string }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 text-slate-500">
      <Loader2 className="h-8 w-8 animate-spin text-navy" />
      <p className="text-sm font-medium">
        {message || "Analyzing routes and sampling weather…"}
      </p>
      <p className="max-w-xs text-center text-xs text-slate-400">
        Generating alternatives, interpolating checkpoints, and querying the
        forecast at each estimated arrival time.
      </p>
    </div>
  );
}

export function ErrorState({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
      <CloudOff className="h-10 w-10 text-red-400" />
      <p className="text-sm font-semibold text-slate-700">
        Could not analyze this trip
      </p>
      <p className="max-w-md text-xs text-slate-500">{message}</p>
      {onRetry && (
        <button
          onClick={onRetry}
          className="mt-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
        >
          Try again
        </button>
      )}
    </div>
  );
}

export function EmptyState() {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
      <Compass className="h-12 w-12 text-slate-300" />
      <p className="text-sm font-semibold text-slate-600">
        Plan a trip to begin
      </p>
      <p className="max-w-sm text-xs text-slate-400">
        Enter an origin, destination, departure time, and load weight, then
        click <span className="font-semibold">Analyze Routes</span>. RouteGuard
        will generate three alternatives and evaluate the weather risk along
        each one.
      </p>
    </div>
  );
}
