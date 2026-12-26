type EthereumProvider = {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
  isMetaMask?: boolean;
};

type SolanaProvider = {
  connect: () => Promise<{ publicKey: { toString: () => string } }>;
  publicKey?: { toString: () => string };
  signTransaction?: (tx: unknown) => Promise<{ serialize: () => Uint8Array }>;
  signAllTransactions?: (txs: unknown[]) => Promise<Array<{ serialize: () => Uint8Array }>>;
  isPhantom?: boolean;
};

declare global {
  interface Window {
    ethereum?: EthereumProvider;
    solana?: SolanaProvider;
    phantom?: { solana?: SolanaProvider };
    solflare?: SolanaProvider;
    backpack?: SolanaProvider;
  }
}

export async function connectEvm(): Promise<{ address: string; chainId: string }> {
  if (!window.ethereum) {
    throw new Error("No injected EVM wallet found. Install MetaMask, or use Sandbox Guided Demo.");
  }
  const accounts = (await window.ethereum.request({ method: "eth_requestAccounts" })) as string[];
  const chainId = (await window.ethereum.request({ method: "eth_chainId" })) as string;
  if (!accounts?.[0]) throw new Error("EVM wallet connection was cancelled.");
  return { address: accounts[0], chainId };
}

export function detectSolanaProvider(): { name: string; provider: SolanaProvider } | null {
  if (window.phantom?.solana) return { name: "Phantom", provider: window.phantom.solana };
  if (window.solana?.isPhantom) return { name: "Phantom", provider: window.solana };
  if (window.solflare) return { name: "Solflare", provider: window.solflare };
  if (window.backpack) return { name: "Backpack", provider: window.backpack };
  if (window.solana) return { name: "Solana", provider: window.solana };
  return null;
}

export async function connectSolana(): Promise<{ address: string; wallet: string }> {
  const detected = detectSolanaProvider();
  if (!detected) {
    throw new Error("No Solana wallet found. Install Phantom, Solflare, or Backpack, or use Sandbox Guided Demo.");
  }
  const result = await detected.provider.connect();
  const address = result.publicKey?.toString() || detected.provider.publicKey?.toString();
  if (!address) throw new Error("Solana wallet connection was cancelled.");
  return { address, wallet: detected.name };
}

export async function signSolanaTransaction(base64Tx: string): Promise<string> {
  const detected = detectSolanaProvider();
  if (!detected?.provider.signTransaction) {
    throw new Error("Connect Phantom, Solflare, or Backpack to sign this trade.");
  }
  const { Transaction, VersionedTransaction } = await import("@solana/web3.js");
  const bytes = Uint8Array.from(atob(base64Tx), (char) => char.charCodeAt(0));
  let signed: { serialize: () => Uint8Array };
  try {
    signed = await detected.provider.signTransaction(VersionedTransaction.deserialize(bytes));
  } catch {
    signed = await detected.provider.signTransaction(Transaction.from(bytes));
  }
  const serialized = signed.serialize();
  let binary = "";
  serialized.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return btoa(binary);
}

export async function switchEvmChain(chainId: number): Promise<void> {
  if (!window.ethereum) throw new Error("EVM wallet not connected.");
  const hex = `0x${chainId.toString(16)}`;
  try {
    await window.ethereum.request({
      method: "wallet_switchEthereumChain",
      params: [{ chainId: hex }],
    });
  } catch {
    throw new Error("Switch the EVM wallet to the selected source chain, then retry.");
  }
}

export async function sendEvmTransaction(tx: {
  from: string;
  to?: string;
  data?: string;
  value?: string;
}): Promise<string> {
  if (!window.ethereum) throw new Error("EVM wallet not connected.");
  const hash = (await window.ethereum.request({
    method: "eth_sendTransaction",
    params: [
      {
        from: tx.from,
        to: tx.to,
        data: tx.data,
        value: tx.value || "0x0",
      },
    ],
  })) as string;
  return hash;
}

export async function approveErc20(input: {
  from: string;
  token: string;
  spender: string;
  amount: string;
}): Promise<string> {
  const spender = input.spender.replace(/^0x/, "").padStart(64, "0");
  const amount = BigInt(input.amount).toString(16).padStart(64, "0");
  const data = `0x095ea7b3${spender}${amount}`;
  return sendEvmTransaction({ from: input.from, to: input.token, data });
}
