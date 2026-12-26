import type { WebhookEventRecord } from "./types";

type Store = {
  events: WebhookEventRecord[];
  seen: Set<string>;
};

const globalStore = globalThis as typeof globalThis & { __vibebridgeWebhooks?: Store };

function store(): Store {
  if (!globalStore.__vibebridgeWebhooks) {
    globalStore.__vibebridgeWebhooks = { events: [], seen: new Set() };
  }
  return globalStore.__vibebridgeWebhooks;
}

export function rememberWebhook(event: WebhookEventRecord): boolean {
  const current = store();
  if (current.seen.has(event.id)) return false;
  current.seen.add(event.id);
  current.events.unshift(event);
  current.events = current.events.slice(0, 200);
  return true;
}

export function listWebhooks(): WebhookEventRecord[] {
  return store().events;
}

export function clearWebhooks(): void {
  globalStore.__vibebridgeWebhooks = { events: [], seen: new Set() };
}
