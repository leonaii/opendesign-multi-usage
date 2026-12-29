export interface TimeoutHandle {
  signal: AbortSignal;
  dispose(): void;
}

/** A request signal that aborts after the given budget; dispose clears the timer. */
export function timeoutSignal(ms: number): TimeoutHandle {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(1, ms));
  timer.unref?.();
  return {
    signal: controller.signal,
    dispose: () => clearTimeout(timer),
  };
}
