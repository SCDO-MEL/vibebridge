import type { BridgeChainId, BridgeToken } from "./types";

export const SOLANA_USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
export const LIFI_SOLANA_CHAIN_ID = 1151111081099710;
export const DEBRIDGE_SOLANA_CHAIN_ID = 7565164;
export const NATIVE_EVM = "0x0000000000000000000000000000000000000000";

export const PLACEHOLDER_EVM_ADDRESS = "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045";
export const PLACEHOLDER_SOLANA_ADDRESS = "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM";

export type ChainConfig = {
  id: BridgeChainId;
  name: string;
  short: string;
  evmChainId: number;
  lifiKey: string;
  nativeSymbol: "ETH" | "POL";
  usdc: string;
  usdcDecimals: number;
  explorer: string;
};

export const CHAINS: Record<BridgeChainId, ChainConfig> = {
  base: {
    id: "base",
    name: "Base",
    short: "BASE",
    evmChainId: 8453,
    lifiKey: "BAS",
    nativeSymbol: "ETH",
    usdc: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
    usdcDecimals: 6,
    explorer: "https://basescan.org",
  },
  arbitrum: {
    id: "arbitrum",
    name: "Arbitrum",
    short: "ARB",
    evmChainId: 42161,
    lifiKey: "ARB",
    nativeSymbol: "ETH",
    usdc: "0xaf88d065e77c8cC2239327C5EDb3A432268e5831",
    usdcDecimals: 6,
    explorer: "https://arbiscan.io",
  },
  ethereum: {
    id: "ethereum",
    name: "Ethereum",
    short: "ETH",
    evmChainId: 1,
    lifiKey: "ETH",
    nativeSymbol: "ETH",
    usdc: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
    usdcDecimals: 6,
    explorer: "https://etherscan.io",
  },
  optimism: {
    id: "optimism",
    name: "Optimism",
    short: "OP",
    evmChainId: 10,
    lifiKey: "OPT",
    nativeSymbol: "ETH",
    usdc: "0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85",
    usdcDecimals: 6,
    explorer: "https://optimistic.etherscan.io",
  },
  polygon: {
    id: "polygon",
    name: "Polygon",
    short: "POL",
    evmChainId: 137,
    lifiKey: "POL",
    nativeSymbol: "POL",
    usdc: "0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359",
    usdcDecimals: 6,
    explorer: "https://polygonscan.com",
  },
};

export const CHAIN_LIST = Object.values(CHAINS);

export function tokenAddress(chain: BridgeChainId, token: BridgeToken): string {
  if (token === "ETH") return NATIVE_EVM;
  return CHAINS[chain].usdc;
}

export function tokenDecimals(chain: BridgeChainId, token: BridgeToken): number {
  return token === "ETH" ? 18 : CHAINS[chain].usdcDecimals;
}

export function toBaseUnits(amount: number, decimals: number): string {
  const [whole, frac = ""] = amount.toString().split(".");
  const padded = (frac + "0".repeat(decimals)).slice(0, decimals);
  const raw = `${whole}${padded}`.replace(/^0+(?=\d)/, "");
  return raw.length ? raw : "0";
}

export function fromBaseUnits(amount: string, decimals: number): number {
  const negative = amount.startsWith("-");
  const digits = (negative ? amount.slice(1) : amount).replace(/^0+(?=\d)/, "") || "0";
  const padded = digits.padStart(decimals + 1, "0");
  const whole = padded.slice(0, -decimals) || "0";
  const frac = padded.slice(-decimals).replace(/0+$/, "");
  const value = Number(frac ? `${whole}.${frac}` : whole);
  return negative ? -value : value;
}

export function isEvmAddress(value: string | undefined | null): value is string {
  return Boolean(value && /^0x[a-fA-F0-9]{40}$/.test(value));
}

export function isSolanaAddress(value: string | undefined | null): value is string {
  return Boolean(value && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value));
}
