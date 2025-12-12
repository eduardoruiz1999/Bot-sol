import { Component, ChangeDetectionStrategy, inject, signal, computed } from '@angular/core';
import { BlockchainService } from '../../services/blockchain.service';
import { CommonModule } from '@angular/common';
import { ModelInfoComponent } from '../model-info/model-info.component';
import { FormsModule } from '@angular/forms';
import { TokenAnalyticsComponent } from '../token-analytics/token-analytics.component';
import { TradeModalComponent } from '../trade-modal/trade-modal.component';
import { ThemeService } from '../../services/theme.service';

@Component({
  selector: 'app-header',
  templateUrl: './header.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, ModelInfoComponent, FormsModule, TokenAnalyticsComponent, TradeModalComponent],
})
export class HeaderComponent {
  blockchainService = inject(BlockchainService);
  themeService = inject(ThemeService);
  
  balance = this.blockchainService.balance;
  loading = this.blockchainService.loading;
  isConnected = this.blockchainService.isConnected;
  fetchBalanceError = this.blockchainService.fetchBalanceError;
  walletError = this.blockchainService.walletError;
  diamondPriceUsd = this.blockchainService.diamondPriceUsd;
  cluster = this.blockchainService.cluster;
  theme = this.themeService.theme;

  showModelInfo = signal(false);
  showAnalytics = signal(false);
  showTradeModal = signal(false);
  showConnectModal = signal(false);
  tradeType = signal<'buy' | 'sell'>('buy');
  isClusterDropdownOpen = signal(false);
  isAddressDropdownOpen = signal(false);

  truncatedPublicKey = computed(() => {
    const key = this.blockchainService.publicKey()?.toBase58();
    if (!key) return '';
    return `${key.slice(0, 4)}...${key.slice(-4)}`;
  });
  
  fullPublicKey = computed(() => this.blockchainService.publicKey()?.toBase58() ?? '');

  async connectPhantom(): Promise<void> {
    await this.blockchainService.connectBrowserWallet();
    this.showConnectModal.set(false);
  }

  connectGuest(): void {
    this.blockchainService.connectGuestWallet();
    this.showConnectModal.set(false);
  }

  disconnect(): void {
    this.blockchainService.disconnect();
    this.isAddressDropdownOpen.set(false);
  }

  copyAddress(): void {
    const key = this.fullPublicKey();
    if (key) {
      navigator.clipboard.writeText(key)
        .catch(err => console.error('Failed to copy address: ', err));
    }
    this.isAddressDropdownOpen.set(false);
  }

  toggleModelInfo(): void {
    this.showModelInfo.update(value => !value);
  }
  
  toggleAnalytics(): void {
    this.showAnalytics.update(value => !value);
  }
  
  toggleTheme(): void {
    this.themeService.toggleTheme();
  }

  openTradeModal(type: 'buy' | 'sell'): void {
    this.tradeType.set(type);
    this.showTradeModal.set(true);
  }
  
  handleTrade(event: { usdAmount: number }): void {
    if (this.tradeType() === 'buy') {
        this.blockchainService.buyTokens(event.usdAmount);
    } else {
        this.blockchainService.sellTokens(event.usdAmount);
    }
    this.showTradeModal.set(false);
  }

  switchCluster(cluster: 'mainnet-beta' | 'devnet'): void {
    this.blockchainService.switchCluster(cluster);
    this.isClusterDropdownOpen.set(false);
  }
}