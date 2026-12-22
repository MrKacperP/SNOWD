const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Runs an order or payment behind the sync animation. The animation never decides the outcome: the
 * task's own result or error always comes back, and the overlay is always closed first. A task that
 * answers `false` was cancelled, so there is nothing to celebrate.
 */
export async function syncRun<T>(task: () => Promise<T>, ui: { hidden: () => boolean; celebrate: () => Promise<void>; close: () => Promise<void> }, minMs = 1700, wait = sleep): Promise<T> {
  const started = Date.now();
  try {
    const result = await task();
    if (result !== false && !ui.hidden()) {
      // A fast answer still gets one full turn, so the animation never just flashes.
      await wait(Math.max(0, minMs - (Date.now() - started)));
      if (!ui.hidden()) await ui.celebrate();
    }
    return result;
  } finally {
    await ui.close();
  }
}
