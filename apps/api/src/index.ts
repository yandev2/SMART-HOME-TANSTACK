import { serve } from '@hono/node-server';
import { cacheService, realtimeBus } from '@repo/core';
import { closeDb } from '@repo/db';
import { serverEnv } from '@repo/env/server';
import { logger } from '@repo/logger';
import { createApp } from './app.js';

realtimeBus.startRedisSubscriber();
const app = createApp();

const server = serve(
  {
    fetch: app.fetch,
    port: serverEnv.API_PORT,
    hostname: serverEnv.API_HOST,
  },
  (info) => {
    logger.info(
      { port: info.port, host: info.address, env: serverEnv.NODE_ENV },
      'Smart Home AI API Server listening',
    );
  },
);

// Proteksi Slowloris tanpa memutus stream SSE realtime berdurasi panjang
if ('headersTimeout' in server) {
  server.headersTimeout = 15_000;
  server.keepAliveTimeout = 65_000;
  server.maxHeadersCount = 100;
}

async function shutdown(signal: string) {
  logger.info({ signal }, 'Shutting down API server gracefully...');
  server.close();
  await realtimeBus.close();
  await cacheService.close();
  await closeDb();
  process.exit(0);
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
