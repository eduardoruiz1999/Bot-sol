import { Injectable, signal, OnDestroy, inject, computed } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { PriceFeedService } from './price-feed.service';
import { BlockchainService } from './blockchain.service';
import { NetworkStateService } from './network-state.service';

export interface PoolInfo {
  address: string;
  totalLiquidityUsd: number;
  volume24hUsd: number;
  fees24hUsd: number;
  pooledDmt: number;
  pooledSol: number;
}

interface GeckoTerminalPoolResponse {
  data: {
    attributes: {
      address: string;
      name: string;
      reserve_in_usd: string;
      volume_usd: {
        h24: string;
      };
    };
  };
}

@Injectable({
  providedIn: 'root',
})
export class PoolInfoService implements OnDestroy {
  private http = inject(HttpClient);
  private priceFeed = inject(PriceFeedService);
  private blockchainService = inject(BlockchainService);
  private networkStateService = inject(NetworkStateService);

  poolInfo = signal<PoolInfo | null>(null);
  loading = signal<boolean>(false);
  error = signal<string | null>(null);

  private readonly mainnetPoolAddress = '8oiVbfQT4ErS1wciaTuJhCSn1EuPn37wThA5MypiBq6K';
  private readonly devnetPoolAddress = 'DEVPooL1bBf25UnAaw1a7p1n6p3f7g9h2j4k6m8n0q'; // Simulated address for Devnet

  private poolAddress = computed(() => {
    return this.networkStateService.cluster() === 'mainnet-beta'
      ? this.mainnetPoolAddress
      : this.devnetPoolAddress;
  });

  private pollingInterval: any;

  constructor() {
    this.startPolling();
  }

  startPolling(): void {
    // Fetch immediately on start
    this.fetchPoolInfo();
    // Then poll every 30 seconds for live data
    this.pollingInterval = setInterval(() => this.fetchPoolInfo(), 30000);
  }

  async fetchPoolInfo(): Promise<void> {
    if (this.poolInfo() === null) {
        this.loading.set(true);
    }
    this.error.set(null);

    const isMainnet = this.networkStateService.cluster() === 'mainnet-beta';

    if (isMainnet) {
      try {
        const url = `https://api.geckoterminal.com/api/v2/networks/solana/pools/${this.poolAddress()}`;
        const response = await firstValueFrom(this.http.get<GeckoTerminalPoolResponse>(url));
        
        const attributes = response.data.attributes;
        const totalLiquidityUsd = parseFloat(attributes.reserve_in_usd);
        const volume24hUsd = parseFloat(attributes.volume_usd.h24);
        const fees24hUsd = volume24hUsd * 0.0025; // Keep fee simulation based on volume

        const solPrice = this.priceFeed.solPriceUsd();
        const dmtPrice = this.blockchainService.diamondPriceUsd();

        if (solPrice <= 0 || dmtPrice <= 0) {
          throw new Error("Price feed is not available. Cannot calculate token reserves.");
        }

        // Assume 50/50 liquidity split by USD value
        const pooledSol = (totalLiquidityUsd / 2) / solPrice;
        const pooledDmt = (totalLiquidityUsd / 2) / dmtPrice;

        this.poolInfo.set({
          address: attributes.address,
          totalLiquidityUsd,
          volume24hUsd,
          fees24hUsd,
          pooledDmt,
          pooledSol,
        });

      } catch (e) {
        this.error.set('Failed to fetch real-time pool data.');
        console.error('Error fetching from GeckoTerminal:', e);
        this.poolInfo.set(null);
      } finally {
        this.loading.set(false);
      }
    } else {
      // Use simulation for Devnet
      this.runDevnetSimulation();
    }
  }

  private runDevnetSimulation(): void {
    const address = this.poolAddress();
    // Base values for simulation
    const basePooledSol = 150;
    const basePooledDmt = 1_500_000;
    const baseVolume24h = 75000;
    
    try {
      const solPrice = this.priceFeed.solPriceUsd();
      const dmtPrice = this.blockchainService.diamondPriceUsd();
      if (solPrice <= 0 || dmtPrice <= 0) {
          throw new Error("Price feed is not available for simulation.");
      }

      // Add some random fluctuation to make it look live
      const pooledSol = basePooledSol * (1 + (Math.random() - 0.5) * 0.05);
      const pooledDmt = basePooledDmt * (1 + (Math.random() - 0.5) * 0.05);
      const volume24hUsd = baseVolume24h * (1 + (Math.random() - 0.5) * 0.1);
      const liquiditySolUsd = pooledSol * solPrice;
      const liquidityDmtUsd = pooledDmt * dmtPrice;
      const totalLiquidityUsd = liquiditySolUsd + liquidityDmtUsd;
      const fees24hUsd = volume24hUsd * 0.0025;

      this.poolInfo.set({
        address,
        totalLiquidityUsd,
        volume24hUsd,
        fees24hUsd,
        pooledDmt,
        pooledSol,
      });

    } catch (e) {
      this.error.set('Failed to run pool simulation.');
      console.error(e);
      this.poolInfo.set(null);
    } finally {
      this.loading.set(false);
    }
  }

  ngOnDestroy(): void {
    if (this.pollingInterval) {
      clearInterval(this.pollingInterval);
    }
  }
}
