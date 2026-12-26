import { Suspense } from "react";
import { connection } from "next/server";
import { VibeBridgeApp } from "@/components/VibeBridgeApp";
import {
  getHostedTerminalUrl,
  getRuntimeMode,
  getTerminalKey,
  runtimeLabel,
  VIBED_TERMINAL_BASE,
} from "@/lib/runtime";
import { DEMO_TOKENS } from "@/lib/terminal/demo";
import { fetchVibedPricing } from "@/lib/vibed/pricing";
import type { TerminalToken, VibedPricing } from "@/lib/types";

async function loadTokens(): Promise<{ tokens: TerminalToken[]; terminalLabel: string; live: boolean }> {
  const key = getTerminalKey();
  try {
    const response = await fetch(`${VIBED_TERMINAL_BASE}/tokens`, {
      headers: { "x-vibed-key": key, Accept: "application/json" },
      cache: "no-store",
    });
    if (!response.ok) {
      return { tokens: DEMO_TOKENS, terminalLabel: "Demo terminal data — live terminal key was rejected", live: false };
    }
    const payload = (await response.json()) as { tokens?: TerminalToken[] };
    if (!payload.tokens?.length) {
      return { tokens: DEMO_TOKENS, terminalLabel: "Demo terminal data — live terminal returned no tokens", live: false };
    }
    return { tokens: payload.tokens, terminalLabel: "Live Vibed Terminal · 0.7% total fee", live: true };
  } catch {
    return { tokens: DEMO_TOKENS, terminalLabel: "Demo terminal data — live terminal unavailable", live: false };
  }
}

async function LoadedApp() {
  await connection();
  const [pricing, market] = await Promise.all([fetchVibedPricing(), loadTokens()]);
  const mode = {
    mode: getRuntimeMode(),
    label: runtimeLabel(),
    terminal: market.live ? ("live" as const) : ("demo" as const),
    terminalLabel: market.terminalLabel,
    hostedTerminalUrl: getHostedTerminalUrl(),
  };

  return (
    <VibeBridgeApp
      initialMode={mode}
      initialPricing={pricing as VibedPricing}
      initialTokens={market.tokens}
    />
  );
}

export default function Home() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center text-sm text-[var(--muted)]">
          Loading VibeBridge…
        </div>
      }
    >
      <LoadedApp />
    </Suspense>
  );
}
