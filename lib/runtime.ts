import type { RuntimeMode } from "./types";

export function getVibedApiKey(): string | undefined {
  const key = process.env.VIBED_API_KEY?.trim();
  return key ? key : undefined;
}

export function getRuntimeMode(): RuntimeMode {
  return getVibedApiKey() ? "live" : "local_sandbox";
}

export function isLocalSandbox(): boolean {
  return getRuntimeMode() === "local_sandbox";
}

export function runtimeLabel(): string {
  return isLocalSandbox()
    ? "Local Sandbox Mode — Add VIBED_API_KEY for Live Vibed Sandbox"
    : "Live Vibed API";
}

export const VIBED_API_BASE = "https://vibed.cards/api/v1";
export const VIBED_TERMINAL_BASE = "https://vibed.cards/api/v1/terminal";

/** Publishable white-label terminal key. Safe to ship in the browser. */
export const DEFAULT_VIBED_TERMINAL_KEY = "pk_term_96bae27eb950848775ddaaf5b9256ad0";
export const DEFAULT_VIBED_TERMINAL_URL = "https://vibed.cards/t/vibebridge";

export function getTerminalKey(): string {
  const key = process.env.NEXT_PUBLIC_VIBED_TERMINAL_KEY?.trim();
  return key || DEFAULT_VIBED_TERMINAL_KEY;
}

export function getHostedTerminalUrl(): string {
  const url = process.env.NEXT_PUBLIC_VIBED_TERMINAL_URL?.trim();
  return url || DEFAULT_VIBED_TERMINAL_URL;
}
