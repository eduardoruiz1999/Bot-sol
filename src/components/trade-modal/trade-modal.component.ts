import { Component, ChangeDetectionStrategy, input, output, signal, computed, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { BlockchainService } from '../../services/blockchain.service';

@Component({
  selector: 'app-trade-modal',
  templateUrl: './trade-modal.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, FormsModule],
})
export class TradeModalComponent {
  blockchainService = inject(BlockchainService);
  
  // Inputs & Outputs
  tradeType = input.required<'buy' | 'sell'>();
  closeModal = output<void>();
  confirmTrade = output<{ usdAmount: number }>();

  // State
  usdAmount = signal<number | null>(null);
  error = signal<string | null>(null);

  // Computed Values
  diamondPriceUsd = this.blockchainService.diamondPriceUsd;
  tokenAmount = computed(() => {
    const price = this.diamondPriceUsd();
    const amount = this.usdAmount();
    if (price > 0 && amount && amount > 0) {
      return amount / price;
    }
    return 0;
  });

  title = computed(() => this.tradeType() === 'buy' ? 'Buy DIAMOND' : 'Sell DIAMOND');
  
  ctaText = computed(() => this.tradeType() === 'buy' ? 'Buy Now' : 'Sell Now');
  
  isCtaDisabled = computed(() => {
    const amount = this.usdAmount();
    return !amount || amount <= 0 || !!this.error();
  });

  onAmountChange(value: number | null): void {
    this.error.set(null);
    if (value === null || value <= 0) {
        return;
    }
    if (this.tradeType() === 'sell') {
        const tokenAmountToSell = value / this.diamondPriceUsd();
        if (tokenAmountToSell > this.blockchainService.balance()) {
            this.error.set('Insufficient balance to sell this amount.');
        }
    }
  }

  onClose(event: Event): void {
    if (event.target === event.currentTarget) {
      this.closeModal.emit();
    }
  }

  executeTrade(): void {
    if (this.isCtaDisabled()) return;
    
    const amount = this.usdAmount();
    if (amount) {
      this.confirmTrade.emit({ usdAmount: amount });
    }
  }
}