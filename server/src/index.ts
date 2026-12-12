import { createApp } from './app';
import { config, assertConfig } from './config';
import { closePool, initPoolTimezone } from './db/pool';
import { purgeExpiredSessions } from './lib/auth';

async function main(): Promise<void> {
  assertConfig();
  initPoolTimezone();
  await purgeExpiredSessions();

  const app = createApp();
  const server = app.listen(config.port, config.host, () => {
    // eslint-disable-next-line no-console
    console.log(`[api] GTN API listening on http://${config.host}:${config.port} (${config.nodeEnv})`);
  });

  const shutdown = async (signal: string) => {
    // eslint-disable-next-line no-console
    console.log(`[api] ${signal} received, shutting down`);
    server.close(async () => {
      try {
        await closePool();
      } finally {
        process.exit(0);
      }
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));

  // Keep sessions tidy without external schedulers.
  const sessionSweep = setInterval(() => {
    purgeExpiredSessions().catch((err) => console.error('[api] session sweep failed:', err));
  }, 60 * 60 * 1000);
  sessionSweep.unref();
}

main().catch((err) => {
  // eslint-disable-next-line no-console
  console.error('[api] failed to start:', err);
  process.exit(1);
});
