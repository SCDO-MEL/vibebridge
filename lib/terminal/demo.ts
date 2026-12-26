import type { TerminalCandle, TerminalHolder, TerminalToken, TerminalTrade } from "../types";

const now = () => Math.floor(Date.now() / 1000);

function spark(seed: number, points = 24): number[] {
  const out: number[] = [];
  let value = seed;
  for (let i = 0; i < points; i += 1) {
    value = Math.max(seed * 0.4, value * (1 + Math.sin(i / 3 + seed) * 0.03));
    out.push(Number(value.toFixed(seed < 1 ? 8 : 4)));
  }
  return out;
}

export const DEMO_TOKENS: TerminalToken[] = [
  {
    mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
    symbol: "BONK",
    name: "Bonk",
    decimals: 5,
    price: 0.0000214,
    change24h: 4.8,
    mcap: 1_620_000_000,
    liquidity: 9_400_000,
    volume24h: 118_000_000,
    holders: 948_000,
    trendingRank: 1,
    stock: false,
    spark: spark(0.000021),
  },
  {
    mint: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm",
    symbol: "WIF",
    name: "dogwifhat",
    decimals: 6,
    price: 1.87,
    change24h: -2.1,
    mcap: 1_860_000_000,
    liquidity: 22_000_000,
    volume24h: 94_000_000,
    holders: 241_000,
    trendingRank: 2,
    stock: false,
    spark: spark(1.9),
  },
  {
    mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN",
    symbol: "JUP",
    name: "Jupiter",
    decimals: 6,
    price: 0.64,
    change24h: 1.6,
    mcap: 860_000_000,
    liquidity: 18_500_000,
    volume24h: 41_000_000,
    holders: 612_000,
    trendingRank: 3,
    stock: false,
    spark: spark(0.62),
  },
  {
    mint: "So11111111111111111111111111111111111111112",
    symbol: "SOL",
    name: "Wrapped SOL",
    decimals: 9,
    price: 148.2,
    change24h: 0.9,
    mcap: 72_000_000_000,
    liquidity: 410_000_000,
    volume24h: 1_200_000_000,
    holders: 2_400_000,
    trendingRank: 4,
    stock: false,
    spark: spark(147),
  },
  {
    mint: "NVDAXxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx111",
    symbol: "NVDA",
    name: "NVIDIA Tokenized Stock",
    decimals: 6,
    price: 138.42,
    change24h: 1.12,
    mcap: 3_400_000_000,
    liquidity: 12_000_000,
    volume24h: 28_000_000,
    holders: 18_400,
    trendingRank: 5,
    stock: true,
    spark: spark(137),
  },
  {
    mint: "TSLAxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx111",
    symbol: "TSLA",
    name: "Tesla Tokenized Stock",
    decimals: 6,
    price: 248.16,
    change24h: -0.74,
    mcap: 790_000_000,
    liquidity: 8_200_000,
    volume24h: 16_400_000,
    holders: 11_200,
    trendingRank: 6,
    stock: true,
    spark: spark(249),
  },
  {
    mint: "AAPLxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx111",
    symbol: "AAPL",
    name: "Apple Tokenized Stock",
    decimals: 6,
    price: 229.08,
    change24h: 0.38,
    mcap: 3_500_000_000,
    liquidity: 9_800_000,
    volume24h: 12_100_000,
    holders: 14_800,
    trendingRank: 7,
    stock: true,
    spark: spark(228),
  },
  {
    mint: "NEW1xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx111",
    symbol: "VIBE",
    name: "Vibe Launch",
    decimals: 6,
    price: 0.042,
    change24h: 36.4,
    mcap: 4_200_000,
    liquidity: 380_000,
    volume24h: 1_900_000,
    holders: 2_140,
    listedAt: "2026-12-26T03:00:00.000Z",
    stock: false,
    spark: spark(0.03),
  },
];

export function demoSearch(q: string): TerminalToken[] {
  const needle = q.trim().toLowerCase();
  return DEMO_TOKENS.filter(
    (token) =>
      token.symbol.toLowerCase().includes(needle) ||
      token.name.toLowerCase().includes(needle) ||
      token.mint.toLowerCase().includes(needle),
  );
}

export function demoToken(mint: string): TerminalToken | undefined {
  return DEMO_TOKENS.find((token) => token.mint === mint);
}

export function demoCandles(mint: string, tf: string): TerminalCandle[] {
  const token = demoToken(mint) ?? DEMO_TOKENS[0];
  const step =
    tf === "1m" ? 60 : tf === "15m" ? 900 : tf === "1h" ? 3600 : tf === "4h" ? 14400 : tf === "1D" ? 86400 : 300;
  const candles: TerminalCandle[] = [];
  let price = token.price * 0.96;
  const start = now() - step * 48;
  for (let i = 0; i < 48; i += 1) {
    const drift = Math.sin(i / 4) * token.price * 0.012;
    const o = price;
    const c = Math.max(token.price * 0.2, o + drift + (i % 5 === 0 ? token.price * 0.004 : -token.price * 0.002));
    const h = Math.max(o, c) * 1.006;
    const l = Math.min(o, c) * 0.994;
    candles.push({ t: start + i * step, o, h, l, c, v: 8000 + i * 120 });
    price = c;
  }
  return candles;
}

export function demoTrades(mint: string): TerminalTrade[] {
  const token = demoToken(mint) ?? DEMO_TOKENS[0];
  return Array.from({ length: 12 }, (_, i) => {
    const side = i % 3 === 0 ? "sell" : "buy";
    const usd = 40 + i * 17.5;
    return {
      id: `tr_${mint.slice(0, 4)}_${i}`,
      side,
      usd,
      amount: usd / token.price,
      price: token.price * (1 + (i - 6) * 0.001),
      wallet: `Demo${i}Wallet111111111111111111111111111`,
      tx: `DemoTx${i}1111111111111111111111111111111111111111111`,
      at: new Date(Date.now() - i * 45_000).toISOString(),
    };
  });
}

export function demoHolders(): TerminalHolder[] {
  return [
    { wallet: "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM", amount: 1_200_000_000, pct: 4.8 },
    { wallet: "5Q544fKrFoe6tsEbD7S8EmxGTJYAKtTVhAW5Q5pge4j1", amount: 860_000_000, pct: 3.4 },
    { wallet: "H6ARHf6YXhGYeQfUzQNGk6rDNnLBQKrenN712K4AQJEG", amount: 540_000_000, pct: 2.1 },
    { wallet: "3xJ8i2bLQ7nR4sYkP1cVh9dWmTqUeZaB6nCfDgHjKlMn", amount: 310_000_000, pct: 1.2 },
  ];
}

export function demoQuote(input: { side: "buy" | "sell"; usd?: number; amount?: string; mint: string }) {
  const token = demoToken(input.mint) ?? DEMO_TOKENS[0];
  if (input.side === "buy") {
    const usd = input.usd ?? 25;
    const fee = usd * 0.007;
    const net = usd - fee;
    const tokens = net / token.price;
    const amountOut = Math.round(tokens * 10 ** token.decimals).toString();
    return {
      quote: {
        amountIn: Math.round(usd * 1_000_000).toString(),
        amountOut,
        minAmountOut: Math.round(Number(amountOut) * 0.99).toString(),
        feeOut: Math.round(fee * 1_000_000).toString(),
        partnerFee: Math.round(fee * 0.7 * 1_000_000).toString(),
        route: ["Demo Route", "Raydium"],
      },
    };
  }
  const amount = Number(input.amount || "0") / 10 ** token.decimals;
  const usd = amount * token.price;
  const fee = usd * 0.007;
  return {
    quote: {
      amountIn: input.amount || "0",
      amountOut: Math.round((usd - fee) * 1_000_000).toString(),
      minAmountOut: Math.round((usd - fee) * 0.99 * 1_000_000).toString(),
      feeOut: Math.round(fee * 1_000_000).toString(),
      partnerFee: Math.round(fee * 0.7 * 1_000_000).toString(),
      route: ["Demo Route", "Raydium"],
    },
  };
}
