export type RuntimeMode = "live" | "local_sandbox";

export type VibedErrorBody = {
  error: {
    code: string;
    message: string;
  };
};

export type VibedPricing = {
  currency: string;
  card_issue_usd: number;
  topup_fee_percent: number;
  topup_fixed_fee_usd: number;
  topup_min_usd: number;
  topup_max_usd: number | null;
  close_fee_usd: number;
  first_topup_min_usd?: number;
  examples?: { amount_usd: number; you_pay_usd: number }[];
  online_card?: {
    card_issue_usd: number;
    topup_fee_percent: number;
    topup_fixed_fee_usd: number;
    topup_min_usd: number;
    examples?: { amount_usd: number; you_pay_usd: number }[];
  };
};

export type VibedCard = {
  id: string;
  status: string;
  type?: string;
  wallet_method?: string;
  first_topup_min_usd?: number;
  client_ref?: string | null;
  name?: string | null;
  email?: string | null;
  created_at?: string;
  last4?: string | null;
  expiry?: string | null;
  balance_usd?: number | null;
  frozen?: boolean;
  activation_pending?: boolean;
  number?: string;
  cvv?: string;
  details_url?: string;
  balance_as_of?: string | null;
  livemode?: boolean;
};

export type VibedPayment = {
  id: string;
  object?: string;
  status: string;
  purpose?: string;
  card_type?: string | null;
  card_id?: string | null;
  amount_usd?: number;
  price_usd?: number;
  fee_usd?: number;
  pay_amount?: number;
  pay_currency?: string;
  pay_network?: string;
  pay_address?: string;
  checkout_url?: string;
  solana_pay_url?: string;
  expires_at?: string;
  received_usdc?: number;
  error?: string;
  client_ref?: string | null;
  livemode?: boolean;
};

export type VibedTransaction = {
  id: string;
  description: string;
  amount_usd: number;
  status: string;
  decline_reason: string | null;
  date: string;
};

export type VibedCode = {
  code: string;
  kind: string;
  received_at: string;
};

export type WebhookEventRecord = {
  id: string;
  type: string;
  created_at: string;
  data: Record<string, unknown>;
  verified: boolean;
  source: "live" | "sandbox" | "simulator";
  received_at: string;
};

export type BridgeChainId = "base" | "arbitrum" | "ethereum" | "optimism" | "polygon";
export type BridgeToken = "USDC" | "ETH";

export type NormalizedQuote = {
  provider: "lifi" | "debridge" | "fallback";
  live: boolean;
  fallback: boolean;
  fallbackReason?: string;
  fromChain: BridgeChainId;
  fromToken: BridgeToken;
  fromAmount: string;
  fromAmountUsd: number;
  toAmount: string;
  toAmountUsd: number;
  toAmountMin: string;
  estimatedArrivalSeconds: number;
  gasFeeUsd: number;
  bridgeFeeUsd: number;
  totalFeeUsd: number;
  route: string[];
  tool: string;
  approvalAddress?: string;
  transaction?: {
    to?: string;
    data?: string;
    value?: string;
    chainId?: number;
    gasLimit?: string;
  };
};

export type BridgeQuoteResponse = {
  request: {
    fromChain: BridgeChainId;
    fromToken: BridgeToken;
    amount: number;
    fromAddress: string;
    toAddress: string;
  };
  selected: NormalizedQuote;
  quotes: NormalizedQuote[];
  vibedPricing: VibedPricing;
  combined: {
    bridgeReceiveUsd: number;
    vibedNewCardUsd: number;
    vibedFirstLoadUsd: number;
    estimatedCardBalanceUsd: number;
    totalUsd: number;
  };
};

export type TerminalToken = {
  mint: string;
  symbol: string;
  name: string;
  logo?: string;
  decimals: number;
  price: number;
  change24h: number;
  mcap: number;
  liquidity: number;
  volume24h: number;
  holders: number;
  trendingRank?: number;
  stock?: boolean;
  listedAt?: string;
  spark?: number[];
};

export type TerminalCandle = {
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
};

export type TerminalTrade = {
  id: string;
  side: "buy" | "sell";
  usd: number;
  amount: number;
  price: number;
  wallet: string;
  tx: string;
  at: string;
};

export type TerminalHolder = {
  wallet: string;
  amount: number;
  pct: number;
};

export type JourneyStep = 1 | 2 | 3 | 4;
