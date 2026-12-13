import { EventEmitter } from 'node:events';
import { Redis } from 'ioredis';
import { serverEnv } from '@repo/env/server';
import { logger } from '@repo/logger';

export type RealtimeEntity =
  'rooms' | 'controllers' | 'devices' | 'presets' | 'wled_devices' | 'wled_presets' | 'schedules';

export interface RealtimeChangeEvent {
  readonly userId: string;
  readonly entity: RealtimeEntity;
  readonly timestamp: number;
}

const REDIS_REALTIME_CHANNEL = 'smart-home:realtime:events';

class SmartHomeRealtimeBus {
  private emitter = new EventEmitter();
  private publisher: Redis | null = null;
  private subscriber: Redis | null = null;
  private publisherInitialized = false;

  constructor() {
    this.emitter.setMaxListeners(600);
  }

  private getPublisher(): Redis | null {
    if (!serverEnv.REDIS_URL) return null;
    if (!this.publisherInitialized) {
      this.publisherInitialized = true;
      const client = new Redis(serverEnv.REDIS_URL, {
        maxRetriesPerRequest: 2,
        enableReadyCheck: true,
      });
      client.on('error', (err) => {
        logger.warn({ err: err.message }, 'Redis realtime publisher error');
      });
      this.publisher = client;
    }
    return this.publisher;
  }

  startRedisSubscriber(): void {
    if (!serverEnv.REDIS_URL || this.subscriber) return;
    const sub = new Redis(serverEnv.REDIS_URL, {
      maxRetriesPerRequest: null,
      enableReadyCheck: true,
    });
    sub.on('error', (err) => {
      logger.warn({ err: err.message }, 'Redis realtime subscriber error');
    });
    sub.on('message', (channel, message) => {
      if (channel !== REDIS_REALTIME_CHANNEL) return;
      try {
        const evt = JSON.parse(message) as RealtimeChangeEvent;
        if (evt.userId && evt.entity) {
          this.emitter.emit(`user:${evt.userId}`, evt);
        }
      } catch {
        // ignore malformed payload
      }
    });
    void sub.subscribe(REDIS_REALTIME_CHANNEL).catch((err) => {
      logger.warn({ err: String(err) }, 'Failed to subscribe Redis realtime channel');
    });
    this.subscriber = sub;
  }

  emitChange(userId: string, entity: RealtimeEntity): void {
    const payload: RealtimeChangeEvent = {
      userId,
      entity,
      timestamp: Date.now(),
    };
    this.emitter.emit(`user:${userId}`, payload);

    const pub = this.getPublisher();
    if (pub && pub.status === 'ready') {
      void pub.publish(REDIS_REALTIME_CHANNEL, JSON.stringify(payload)).catch(() => undefined);
    }
  }

  subscribe(userId: string, listener: (event: RealtimeChangeEvent) => void): () => void {
    const channel = `user:${userId}`;
    this.emitter.on(channel, listener);
    return () => {
      this.emitter.off(channel, listener);
    };
  }

  async close(): Promise<void> {
    if (this.subscriber) {
      await this.subscriber.quit().catch(() => undefined);
      this.subscriber = null;
    }
    if (this.publisher) {
      await this.publisher.quit().catch(() => undefined);
      this.publisher = null;
    }
    this.publisherInitialized = false;
  }
}

export const realtimeBus = new SmartHomeRealtimeBus();
