import { Injectable, signal, OnDestroy } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

interface CoinGeckoResponse {
  solana: {
    usd: number;
  };
}

@Injectable({
  providedIn: 'root',
})
export class PriceFeedService implements OnDestroy {
  solPriceUsd = signal<number>(0);
  private pollingInterval: any;

  constructor(private http: HttpClient) {
    this.startPolling();
  }

  private async fetchPrice(): Promise<void> {
    const url = 'https://api.coingecko.com/api/v3/simple/price?ids=solana&vs_currencies=usd';
    try {
      const response = await firstValueFrom(this.http.get<CoinGeckoResponse>(url));
      if (response?.solana?.usd) {
        this.solPriceUsd.set(response.solana.usd);
      }
    } catch (error) {
      console.error('Error fetching SOL price from CoinGecko:', error);
      // Don't update the price on error to avoid showing 0
    }
  }

  startPolling(): void {
    // Fetch immediately on start
    this.fetchPrice(); 
    // Then poll every 30 seconds
    this.pollingInterval = setInterval(() => this.fetchPrice(), 30000);
  }

  ngOnDestroy(): void {
    if (this.pollingInterval) {
      clearInterval(this.pollingInterval);
    }
  }
}