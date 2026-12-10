// Runs once when the Next.js server starts. Starts the SOC Metrics auto sync:
// every minute it checks whether the last sync is older than the interval set
// in SOC Metrics > Settings, so incidents stay fresh even when nobody has the
// page open.
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  // Keep API keys and tokens out of the logs (HTTP client errors carry request headers).
  const { installLogRedaction } = await import('@/utils/log-redact');
  installLogRedaction();
  // Demo container (Other > Demo Environment): sample data only, so no SOC
  // Metrics sync; the public threat feeds still sync.
  const demo = process.env.DEMO_MODE === 'true';
  const { syncIfStale } = await import('@/utils/soc-sync');
  const tick = (): void => {
    syncIfStale().catch((error: unknown) => {
      console.error('[soc-sync] auto sync check failed:', error instanceof Error ? error.message : error);
    });
  };
  if (!demo) {
    setTimeout(tick, 30_000);
    setInterval(tick, 60_000);
  }

  // Threat Feeds: each source is pulled when it is older than its interval.
  const { syncFeeds } = await import('@/utils/threat-feeds');
  const feedTick = (): void => {
    syncFeeds().catch((error: unknown) => {
      console.error('[threat-feeds] sync failed:', error instanceof Error ? error.message : error);
    });
  };
  setTimeout(feedTick, 90_000);
  setInterval(feedTick, 10 * 60_000);

  // Automatic AI triage (SecOps > Playbook > Run mode): off (manual) by default;
  // when on, new alerts / cases are checked at the interval set there.
  if (!demo) {
    const { runTriageAuto } = await import('@/utils/triage-auto');
    const triageTick = (): void => {
      runTriageAuto().catch((error: unknown) => {
        console.error('[triage-auto] check failed:', error instanceof Error ? error.message : error);
      });
    };
    setTimeout(triageTick, 120_000);
    setInterval(triageTick, 60_000);
  }
}
