import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { resolveApiUrl } from './api-client';

const ENTITY_QUERY_KEY: Record<string, string[]> = {
  rooms: ['rooms'],
  controllers: ['controllers'],
  devices: ['devices'],
  presets: ['presets'],
  wled_devices: ['wled-devices'],
  wled_presets: ['wled-presets'],
  schedules: ['schedules'],
};

export function useSmartHomeRealtime(enabled: boolean) {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;

    const es = new EventSource(resolveApiUrl('/api/realtime/events'), {
      withCredentials: true,
    });

    let timer: ReturnType<typeof setTimeout> | null = null;
    const pendingKeys = new Set<string>();

    const flush = () => {
      for (const key of pendingKeys) {
        void queryClient.invalidateQueries({ queryKey: [key] });
      }
      pendingKeys.clear();
      timer = null;
    };

    es.addEventListener('change', (evt) => {
      try {
        const data = JSON.parse((evt as MessageEvent<string>).data) as { entity?: string };
        const keys = data.entity ? ENTITY_QUERY_KEY[data.entity] : undefined;
        if (keys) {
          for (const k of keys) pendingKeys.add(k);
        }
        if (timer) clearTimeout(timer);
        timer = setTimeout(flush, 150);
      } catch {
        // ignore malformed SSE event
      }
    });

    return () => {
      if (timer) clearTimeout(timer);
      es.close();
    };
  }, [enabled, queryClient]);
}
