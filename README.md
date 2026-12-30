# VibeBridge

VibeBridge is a Next.js app for the **Vibed Hackathon on Solana — “Bring users to Solana”** track. It brings EVM users and liquidity onto Solana, then lands that value in a Vibed **virtual card** and a live white-label trading terminal.

## Live Demo & Links

- **Live App:** [https://pale-kestrel-6b39.apps.grok.bot](https://pale-kestrel-6b39.apps.grok.bot)
- **Hosted Vibed White-Label Terminal:** [https://vibed.cards/t/vibebridge](https://vibed.cards/t/vibebridge)
- **Live Demo Video (1m40s, 1280×720, zero mockups):** <a href="https://github.com/SCDO-MEL/vibebridge/releases/tag/v1.0.0"><strong>▶ Watch the live demo (GitHub Release v1.0.0)</strong></a> · <a href="https://github.com/SCDO-MEL/vibebridge/releases/download/v1.0.0/vibebridge-demo.mp4">Direct MP4 download</a>

  Direct video URL: https://github.com/SCDO-MEL/vibebridge/releases/download/v1.0.0/vibebridge-demo.mp4

## Problem

Most Solana onboarding still asks EVM users to leave Base, Arbitrum, Ethereum, Optimism, or Polygon, find a bridge, swap into Solana USDC, then separately discover a card or a trading app. That path loses users before they ever hold Solana assets.

VibeBridge compresses the journey into one product:

1. Quote and bridge EVM USDC or ETH into **Solana USDC**
2. Settle with **Solana Pay** into a branded Vibed **virtual card** (Apple Pay / Google Pay ready, no KYC)
3. Spend from the virtual card
4. Trade live Solana tokens and tokenized RWA stocks, then **Take Profit → Top Up Virtual Card**

## Architecture

```
EVM wallet (MetaMask)                 Solana wallet (Phantom / Solflare / Backpack)
        │                                              │
        ▼                                              ▼
┌──────────────────────────────────────────────────────────────────────────┐
│ VibeBridge · Next.js App Router · TypeScript · Tailwind                  │
│ 4-step journey: Bridge → Solana Pay → Virtual card → Terminal            │
└───────────────┬───────────────────────────┬───────────────────┬──────────┘
                │                           │                   │
                ▼                           ▼                   ▼
     POST /api/bridge/quote        /api/vibed/*          /api/terminal/*
     LI.FI + deBridge live         Cards API v2          White-label Terminal
     quotes + fallback             server proxy          live markets
                │                           │                   │
                ▼                           ▼                   ▼
         Solana USDC              POST /api/v1/payments   GET /tokens, /quote
                                  Solana Pay checkout     hosted terminal
                                  virtual card issue      https://vibed.cards/t/vibebridge
                                  and top-up
                                            │
                                            ▼
                                 POST /api/webhooks/vibed
                                 HMAC-SHA256 X-Vibed-Signature
```

Cross-chain quotes come from the public LI.FI and deBridge APIs. If those APIs are unreachable, the app returns a clearly labeled fallback quote instead of crashing.

## Vibed integrations

**Cards API v2** stays on the server. The browser never sees `VIBED_API_KEY`. Every Vibed `POST` sends `Authorization: Bearer`, `Idempotency-Key`, and `client_ref`. The app covers pricing, Solana Pay checkout, card issue/top-up, reveal, freeze, transactions, 3-D Secure codes, and Apple Pay / Google Pay wallet links.

When `VIBED_API_KEY` is missing, VibeBridge runs **Local Sandbox Mode — Add VIBED_API_KEY for Live Vibed Sandbox** so the virtual card lifecycle still works end to end.

**White-label Trading Terminal** uses the publishable key `NEXT_PUBLIC_VIBED_TERMINAL_KEY` (`x-vibed-key`). The VibeBridge terminal is live at [https://vibed.cards/t/vibebridge](https://vibed.cards/t/vibebridge), with a 0.5% partner fee + 0.2% Vibed fee (0.7% total). The embedded terminal loads live Solana tokens, candles, trades, and swap quotes from `https://vibed.cards/api/v1/terminal`.

## Features

- Live EVM → Solana quotes for Base, Arbitrum, Ethereum, Optimism, and Polygon
- Injected EVM and Solana wallets, plus a **Sandbox Guided Demo** for judges
- Full Vibed Cards API v2 server routes and webhook inspector
- Live embedded terminal with Trending / New / Stocks, search, chart, buy/sell, and hosted terminal link
- Dual runtime for cards: live Vibed API when `VIBED_API_KEY` is set, local sandbox otherwise

## Environment variables

Copy `.env.example` to `.env.local`. Do not commit secrets.

| Variable | Where | Purpose |
| --- | --- | --- |
| `VIBED_API_KEY` | Server only | Vibed Cards API key. Never expose this to the browser. Leave empty for Local Sandbox Mode. |
| `VIBED_WEBHOOK_SECRET` | Server only | Secret for `X-Vibed-Signature` verification. |
| `NEXT_PUBLIC_VIBED_TERMINAL_KEY` | Browser-safe | Publishable terminal key. Defaults to the VibeBridge key if unset. |
| `NEXT_PUBLIC_VIBED_TERMINAL_URL` | Browser-safe | Hosted terminal URL. Defaults to `https://vibed.cards/t/vibebridge`. |

## Local setup

```bash
npm install
cp .env.example .env.local
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

```bash
npm test
npm run build
```

## Judge demo path

1. Click **Start Sandbox Guided Demo**
2. Review the live Base → Solana quote, fees, and Vibed pricing
3. Watch Solana Pay settle and the virtual card switch on
4. Reveal virtual card details and generate a fresh Apple Pay / Google Pay QR
5. Trade in the live terminal, or open the hosted VibeBridge terminal
6. Use **Take Profit → Top Up Virtual Card**, then inspect verified webhook events

## Terminology

The card is always a **virtual card** in UI copy, labels, and documentation.

## Security

- `VIBED_API_KEY` and `VIBED_WEBHOOK_SECRET` are read only from server `process.env`
- The terminal key is publishable and is the only Vibed credential used in the browser
- Card, payment, reveal, top-up, freeze, 3-D Secure, and webhook-inspector routes stay on the server. Each browser gets its own session, so one visitor cannot list or change another visitor's virtual cards
- Local Sandbox Mode stores the visitor's virtual card, payment, balance, and recent webhook events in an HMAC-signed HttpOnly `vibebridge_sandbox` cookie so serverless instances can resume the same card lifecycle
- Reveal is a cardholder POST for that session only; a query flag or client header cannot return the full number or CVV
- Card issue, checkout, and top-up are rate-limited
- Wallet links are generated fresh and never stored
- Webhooks are accepted only after `crypto.timingSafeEqual` HMAC verification with `VIBED_WEBHOOK_SECRET`
