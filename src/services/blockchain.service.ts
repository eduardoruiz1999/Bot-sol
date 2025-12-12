import { Injectable, signal, computed, effect, inject } from '@angular/core';
import { Connection, PublicKey, clusterApiUrl, Keypair } from '@solana/web3.js';
import { PriceFeedService } from './price-feed.service';
import { NetworkStateService, SolanaCluster } from './network-state.service';

// --- Base58 decoding utility ---
const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const ALPHABET_MAP: { [char: string]: number } = {};
for (let i = 0; i < ALPHABET.length; i++) {
  ALPHABET_MAP[ALPHABET.charAt(i)] = i;
}
const BASE = 58;

function bs58decode(str: string): Uint8Array {
  if (str.length === 0) return new Uint8Array();

  let i, j, bytes = [0];
  for (i = 0; i < str.length; i++) {
    const c = str[i];
    if (!(c in ALPHABET_MAP)) throw new Error('Non-base58 character');
    
    for (j = 0; j < bytes.length; j++) bytes[j] *= BASE;
    bytes[0] += ALPHABET_MAP[c];

    let carry = 0;
    for (j = 0; j < bytes.length; j++) {
      bytes[j] += carry;
      carry = bytes[j] >> 8;
      bytes[j] &= 0xff;
    }

    while (carry) {
      bytes.push(carry & 0xff);
      carry >>= 8;
    }
  }

  // deal with leading zeros
  for (i = 0; str[i] === '1' && i < str.length - 1; i++) {
    bytes.push(0);
  }

  return new Uint8Array(bytes.reverse());
}
// --- End of Base58 utility ---

@Injectable({
  providedIn: 'root',
})
export class BlockchainService {
  priceFeedService = inject(PriceFeedService);
  networkStateService = inject(NetworkStateService);
  
  private readonly mainnetTokenAddress = '5zJo2GzYRgiZw5j3SBNpuqVcGok35kT3ADwsw74yJWV6';
  // Using USDC on Devnet as a valid, existing SPL token for demonstration
  private readonly devnetTokenAddress = 'Gh9ZwEmdLJ8DscKNTkTqPbNwLNNBjuSzaG9Vp2KGtKJr';

  diamondTokenAddress = computed(() => {
    return this.cluster() === 'mainnet-beta' ? this.mainnetTokenAddress : this.devnetTokenAddress;
  });
  
  balance = signal<number>(0);
  loading = signal<boolean>(false);
  publicKey = signal<PublicKey | null>(null);
  isConnected = computed(() => !!this.publicKey());
  fetchBalanceError = signal<string | null>(null);
  walletError = signal<string | null>(null);
  cluster = this.networkStateService.cluster;

  // 1 DIAMOND = 0.0001 SOL (simulation)
  diamondPriceUsd = computed(() => this.priceFeedService.solPriceUsd() * 0.0001);
  
  private keypair = signal<Keypair | null>(null);
  private connection = computed(() => {
    const currentCluster = this.cluster();
    const endpoint = currentCluster === 'mainnet-beta'
        ? 'https://rpc.ankr.com/solana'
        : clusterApiUrl('devnet');
    return new Connection(endpoint);
  });

  constructor() {
    // This effect handles fetching balance whenever the wallet or network changes.
    effect(() => {
      this.walletError.set(null); // Clear wallet error on network change
      if (this.isConnected()) {
        this.fetchBalance();
      } else {
        // Reset state when disconnected
        this.balance.set(0);
        this.loading.set(false);
        this.fetchBalanceError.set(null);
      }
    });
  }

  disconnect(): void {
    this.keypair.set(null);
    this.publicKey.set(null);
    this.balance.set(0);
    this.fetchBalanceError.set(null);
    this.walletError.set(null);
  }

  async connectBrowserWallet(): Promise<void> {
    this.walletError.set(null);
    const provider = (window as any).solana || (window as any).phantom?.solana;
    if (provider?.isPhantom) {
      try {
        const resp = await provider.connect({ onlyIfTrusted: false });
        const publicKey = new PublicKey(resp.publicKey.toString());
        this.publicKey.set(publicKey);
        this.keypair.set(null); // Keypair is not available for browser wallets
      } catch (err) {
        console.error('User rejected the connection request:', err);
        this.walletError.set('Connection rejected.');
      }
    } else {
      this.walletError.set('Phantom not found.');
      // Direct user to install Phantom
      window.open('https://phantom.app/', '_blank');
    }
  }
  
  connectGuestWallet(): void {
    this.walletError.set(null);
    try {
      const privateKeyStr = '5VqjB57PnrTUSQRoN8skwKtstqPrMFJiZaDGz6BF5FuKhSGSYhbcwPdgKPVNbgtWhi9AkJ8z8HvgaBDzccNHjzE3';
      const secretKey = bs58decode(privateKeyStr);

      if (secretKey.length !== 64) {
          throw new Error(`Invalid secret key length after decoding: ${secretKey.length}. Expected 64 bytes.`);
      }
      
      const keypair = Keypair.fromSecretKey(secretKey);
      this.keypair.set(keypair);
      this.publicKey.set(keypair.publicKey);
    } catch (error) {
      console.error('Failed to load guest wallet:', error);
      this.walletError.set('Could not load guest wallet.');
      this.disconnect();
    }
  }

  switchCluster(cluster: SolanaCluster): void {
    this.networkStateService.switchCluster(cluster);
  }

  async fetchBalance(): Promise<void> {
    const pubKey = this.publicKey();
    if (!pubKey) return;

    this.loading.set(true);
    this.fetchBalanceError.set(null);

    try {
      await this.tryFetchBalanceWithConnection(this.connection());
    } catch (error) {
      this.handleFetchError(error, 'Failed to fetch token balance');
    } finally {
      this.loading.set(false);
    }
  }

  private async tryFetchBalanceWithConnection(connection: Connection): Promise<void> {
    const pubKey = this.publicKey();
    if (!pubKey) {
        throw new Error("Public key not available.");
    }
      
    const tokenMint = new PublicKey(this.diamondTokenAddress());
    const tokenAccounts = await connection.getParsedTokenAccountsByOwner(
      pubKey,
      { mint: tokenMint }
    );

    if (tokenAccounts.value.length > 0) {
      const accountInfo = tokenAccounts.value[0].account.data.parsed.info;
      this.balance.set(accountInfo.tokenAmount.uiAmount || 0);
    } else {
      this.balance.set(0);
    }
  }

  private handleFetchError(error: unknown, contextMessage: string): void {
    console.error(`${contextMessage}:`, error);
    this.balance.set(0); 
    
    let errorMessage = 'RPC Error: Could not fetch balance.';
    const errorString = String(error).toLowerCase();

    if (errorString.includes('token mint could not be unpacked')) {
      errorMessage = 'Invalid Token Address for this network.';
    } else if (error instanceof Error) {
      errorMessage = error.message.split('\n')[0];
    }
    
    this.fetchBalanceError.set(errorMessage);
  }
  
  debit(amount: number): void {
    if (!this.isConnected()) return;
    this.loading.set(true);
    setTimeout(() => {
      this.balance.update(currentBalance => {
        const newBalance = currentBalance - amount;
        return newBalance < 0 ? 0 : newBalance;
      });
      this.loading.set(false);
    }, 500);
  }

  buyTokens(usdAmount: number): void {
    if (!this.isConnected() || this.diamondPriceUsd() <= 0) return;
    const tokenAmount = usdAmount / this.diamondPriceUsd();
    
    this.loading.set(true);
    setTimeout(() => {
      this.balance.update(currentBalance => currentBalance + tokenAmount);
      this.loading.set(false);
    }, 500);
  }

  sellTokens(usdAmount: number): void {
    if (!this.isConnected() || this.diamondPriceUsd() <= 0) return;
    const tokenAmount = usdAmount / this.diamondPriceUsd();
    this.debit(tokenAmount);
  }
}