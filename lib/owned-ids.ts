type Kind = "card" | "payment";

type Store = {
  cards: Map<string, string>;
  payments: Map<string, string>;
};

const globalStore = globalThis as typeof globalThis & { __vibebridgeOwnedIds?: Store };

function store(): Store {
  if (!globalStore.__vibebridgeOwnedIds) {
    globalStore.__vibebridgeOwnedIds = { cards: new Map(), payments: new Map() };
  }
  return globalStore.__vibebridgeOwnedIds;
}

export function rememberOwned(viewerSub: string, kind: Kind, id: string | null | undefined): void {
  if (!id) return;
  store()[kind === "card" ? "cards" : "payments"].set(id, viewerSub);
}

export function rememberedOwner(kind: Kind, id: string): string | undefined {
  return store()[kind === "card" ? "cards" : "payments"].get(id);
}

export function viewerOwnsRemembered(viewerSub: string, kind: Kind, id: string): boolean {
  return rememberedOwner(kind, id) === viewerSub;
}
