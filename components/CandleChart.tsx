"use client";

import type { TerminalCandle } from "@/lib/types";

export function CandleChart({ candles }: { candles: TerminalCandle[] }) {
  if (!candles.length) {
    return <div className="flex h-56 items-center justify-center text-sm text-[var(--muted)]">No candles yet</div>;
  }

  const width = 640;
  const height = 220;
  const pad = 12;
  const highs = candles.map((c) => c.h);
  const lows = candles.map((c) => c.l);
  const max = Math.max(...highs);
  const min = Math.min(...lows);
  const span = max - min || 1;
  const slot = (width - pad * 2) / candles.length;

  const y = (price: number) => pad + ((max - price) / span) * (height - pad * 2);

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-56 w-full">
      {candles.map((candle, index) => {
        const x = pad + index * slot + slot / 2;
        const up = candle.c >= candle.o;
        const color = up ? "#14F195" : "#FF6B7A";
        const top = y(Math.max(candle.o, candle.c));
        const bottom = y(Math.min(candle.o, candle.c));
        return (
          <g key={candle.t}>
            <line x1={x} x2={x} y1={y(candle.h)} y2={y(candle.l)} stroke={color} strokeWidth="1.2" />
            <rect
              x={x - Math.max(2, slot * 0.28)}
              y={top}
              width={Math.max(4, slot * 0.56)}
              height={Math.max(1.5, bottom - top)}
              fill={color}
              rx="1"
            />
          </g>
        );
      })}
    </svg>
  );
}
