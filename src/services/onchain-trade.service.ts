import { Injectable, signal, inject, OnDestroy } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom, Subject, Observable } from 'rxjs';
import { BlockchainService } from './blockchain.service';
import { NetworkStateService } from './network-state.service';

// Updated to use a string ID for transaction hashes
export interface LiveTransaction {
  id: string;
  type: 'buy' | 'sell';
  amountDmt: number;
  amountUsd: number;
  trader: string;
  timestamp: Date;
}

// --- GeckoTerminal API Response Interfaces ---
interface GeckoTerminalTrade {
  attributes: {
    block_timestamp: string;
    kind: 'buy' | 'sell';
    volume_in_usd: string;
    tx_hash: string;
    maker_address: string;
    from_token_amount: string;
    to_token_amount: string;
  };
  relationships: {
    from_token: { data: { id: string } };
    to_token: { data: { id: string } };
  };
}

interface GeckoTerminalTradesResponse {
  data: GeckoTerminalTrade[];
}
// --- End of API Interfaces ---

@Injectable({
  providedIn: 'root',
})
export class OnchainTradeService implements OnDestroy {
  private http = inject(HttpClient);
  private blockchainService = inject(BlockchainService);
  private networkStateService = inject(NetworkStateService);
  
  private transactionsSubject = new Subject<LiveTransaction>();
  transactions$: Observable<LiveTransaction> = this.transactionsSubject.asObservable();
  connectionStatus = signal<'connecting' | 'connected' | 'disconnected'>('disconnected');

  private tradeInterval: any;
  private processedTxHashes = new Set<string>();
  private readonly POLLING_INTERVAL_MS = 15000; // Fetch new trades every 15 seconds

  connect(): void {
    if (this.connectionStatus() === 'connected' || this.connectionStatus() === 'connecting') {
      return;
    }

    this.disconnect(); // Clear any existing intervals
    this.connectionStatus.set('connecting');

    setTimeout(() => {
      this.connectionStatus.set('connected');
      // Fetch immediately, then start polling
      this.fetchAndProcessTrades();
      this.tradeInterval = setInterval(() => this.fetchAndProcessTrades(), this.POLLING_INTERVAL_MS);
    }, 1000);
  }

  disconnect(): void {
    if (this.tradeInterval) {
      clearInterval(this.tradeInterval);
      this.tradeInterval = null;
    }
    this.connectionStatus.set('disconnected');
  }

  ngOnDestroy(): void {
    this.disconnect();
  }
  
  private async fetchAndProcessTrades(): Promise<void> {
    if (this.networkStateService.cluster() === 'mainnet-beta') {
      await this.fetchLiveTrades();
    } else {
      // For devnet, fall back to emitting a single simulated trade per interval
      this.emitSimulatedTrade();
    }
  }

  private async fetchLiveTrades(): Promise<void> {
    const poolAddress = '8oiVbfQT4ErS1wciaTuJhCSn1EuPn37wThA5MypiBq6K';
    const url = `https://api.geckoterminal.com/api/v2/networks/solana/pools/${poolAddress}/trades`;

    try {
      const response = await firstValueFrom(this.http.get<GeckoTerminalTradesResponse>(url));
      
      const newTrades = response.data.filter(trade => !this.processedTxHashes.has(trade.attributes.tx_hash));

      if (newTrades.length === 0) return;

      // Process trades oldest to newest and stagger their appearance
      newTrades.reverse().forEach((trade, index) => {
        this.processedTxHashes.add(trade.attributes.tx_hash);
        
        const mappedTrade = this.mapApiTradeToLiveTransaction(trade);
        if (mappedTrade) {
            setTimeout(() => {
                this.transactionsSubject.next(mappedTrade);
            }, index * 750); // Stagger by 750ms for a "live feed" feel
        }
      });
      
      // Keep the hash set from growing indefinitely
      if (this.processedTxHashes.size > 200) {
        const toDelete = Array.from(this.processedTxHashes).slice(0, 100);
        toDelete.forEach(hash => this.processedTxHashes.delete(hash));
      }

    } catch (error) {
      console.error('Error fetching live trades from GeckoTerminal:', error);
      // In case of an API error, we could potentially switch to simulated data or show an error state
    }
  }
  
  private mapApiTradeToLiveTransaction(trade: GeckoTerminalTrade): LiveTransaction | null {
    const { attributes, relationships } = trade;
    
    const fromTokenId = relationships.from_token.data.id;
    const toTokenId = relationships.to_token.data.id;
    const diamondTokenFullId = `solana_${this.blockchainService.diamondTokenAddress()}`;

    let amountDmt: number;
    if (fromTokenId === diamondTokenFullId) {
        amountDmt = parseFloat(attributes.from_token_amount);
    } else if (toTokenId === diamondTokenFullId) {
        amountDmt = parseFloat(attributes.to_token_amount);
    } else {
        return null; // This trade doesn't involve our token
    }
    
    const traderAddress = attributes.maker_address;
    
    return {
      id: attributes.tx_hash,
      type: attributes.kind,
      amountDmt: amountDmt,
      amountUsd: parseFloat(attributes.volume_in_usd),
      trader: `${traderAddress.slice(0, 4)}...${traderAddress.slice(-4)}`,
      timestamp: new Date(attributes.block_timestamp),
    };
  }

  private emitSimulatedTrade(): void {
    const newTx = this.createSimulatedTransaction();
    this.transactionsSubject.next(newTx);
  }

  private createSimulatedTransaction(): LiveTransaction {
    const type = Math.random() > 0.5 ? 'buy' : 'sell';
    const amountDmt = Math.random() * 500 + 10;
    const price = this.blockchainService.diamondPriceUsd() * (1 + (Math.random() - 0.5) * 0.02);
    
    const generateTraderAddress = () => {
      const chars = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
      let address = '';
      const length = Math.floor(Math.random() * 13) + 32;
      for (let i = 0; i < length; i++) {
        address += chars.charAt(Math.floor(Math.random() * chars.length));
      }
      return `${address.slice(0, 4)}...${address.slice(-4)}`;
    };

    return {
      id: crypto.randomUUID(), // Use a random string for the ID
      type: type,
      amountDmt: amountDmt,
      amountUsd: amountDmt * price,
      trader: generateTraderAddress(),
      timestamp: new Date(),
    };
  }
}
