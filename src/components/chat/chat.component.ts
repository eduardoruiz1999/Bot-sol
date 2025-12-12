import { Component, ChangeDetectionStrategy, inject, signal, ElementRef, viewChild, effect } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { GeminiService } from '../../services/gemini.service';
import { BlockchainService } from '../../services/blockchain.service';
import { PoolInfoService } from '../../services/pool-info.service';
import { PriceFeedService } from '../../services/price-feed.service';

declare var marked: {
  parse(markdown: string): string;
};

interface Message {
  sender: 'user' | 'ai';
  text: string;
}

const CHAT_HISTORY_KEY = 'diamond-ai-chat-history';

@Component({
  selector: 'app-chat',
  templateUrl: './chat.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, CommonModule],
})
export class ChatComponent {
  geminiService = inject(GeminiService);
  blockchainService = inject(BlockchainService);
  poolInfoService = inject(PoolInfoService);
  priceFeedService = inject(PriceFeedService);
  sanitizer = inject(DomSanitizer);

  prompt = signal('');
  messages = signal<Message[]>(this.loadMessages());
  loading = signal(false);
  error = signal<string | null>(null);

  scrollContainer = viewChild<ElementRef<HTMLDivElement>>('scrollContainer');

  constructor() {
    effect(() => {
      // Auto-scroll whenever messages change
      this.scrollToBottom();
    });

    effect(() => {
        // Save history whenever messages change
        this.saveMessages(this.messages());
    });
  }

  private loadMessages(): Message[] {
    try {
      const saved = localStorage.getItem(CHAT_HISTORY_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return parsed;
        }
      }
    } catch (e) {
      console.error('Could not load chat history:', e);
    }
    return [{ sender: 'ai', text: "Welcome to Diamond AI. How can I assist you today? Each query costs 1 DIAMOND token." }];
  }

  private saveMessages(messages: Message[]): void {
    try {
      localStorage.setItem(CHAT_HISTORY_KEY, JSON.stringify(messages));
    } catch (e) {
      console.error('Could not save chat history:', e);
    }
  }
  
  clearChat(): void {
    localStorage.removeItem(CHAT_HISTORY_KEY);
    this.messages.set([{ sender: 'ai', text: "Welcome to Diamond AI. How can I assist you today? Each query costs 1 DIAMOND token." }]);
    this.prompt.set('');
    this.error.set(null);
  }

  async analyzePool(): Promise<void> {
    if (this.loading()) {
      return;
    }

    if (!this.blockchainService.isConnected()) {
      this.error.set("Please connect your wallet to use the AI analysis feature.");
      return;
    }

    if (this.blockchainService.balance() < 1) {
      this.error.set("Insufficient DIAMOND balance for analysis. Each analysis costs 1 token.");
      return;
    }
    
    const poolInfo = this.poolInfoService.poolInfo();
    const solPrice = this.priceFeedService.solPriceUsd();
    const dmtPrice = this.blockchainService.diamondPriceUsd();

    if (!poolInfo) {
      this.error.set("Pool data is not available yet. Please wait a moment and try again.");
      return;
    }

    this.error.set(null);
    this.messages.update(msgs => [...msgs, { sender: 'user', text: 'Please provide an AI analysis of the current DIAMOND/SOL pool data.' }]);
    this.loading.set(true);
    
    this.messages.update(msgs => [...msgs, { sender: 'ai', text: '' }]);

    const analysisPrompt = `
      As a crypto market analyst, please provide a brief, easy-to-understand analysis of the following liquidity pool data for the DIAMOND/SOL token pair. Be concise (2-3 short paragraphs) and provide insights for a retail trader. Focus on liquidity, volume, and the relationship between them.

      Current On-Chain Data:
      - Total Liquidity (USD): $${poolInfo.totalLiquidityUsd.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
      - 24-hour Trading Volume (USD): $${poolInfo.volume24hUsd.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
      - Pooled DIAMOND tokens: ${poolInfo.pooledDmt.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
      - Pooled SOL tokens: ${poolInfo.pooledSol.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
      - Current DIAMOND Price (USD): $${dmtPrice.toFixed(4)}
      - Current SOL Price (USD): $${solPrice.toFixed(2)}

      Based on this data, what is your assessment of the pool's current health and market activity?
    `;

    try {
      const stream = this.geminiService.generateResponseStream(analysisPrompt);
      for await (const chunk of stream) {
        this.messages.update(msgs => {
          const newMsgs = [...msgs];
          newMsgs[newMsgs.length - 1] = { 
            ...newMsgs[newMsgs.length - 1], 
            text: newMsgs[newMsgs.length - 1].text + chunk 
          };
          return newMsgs;
        });
      }
      this.blockchainService.debit(1);
    } catch (e) {
      const errorMessage = e instanceof Error ? e.message : 'An unknown error occurred.';
      this.error.set(`Error generating analysis: ${errorMessage}`);
      this.messages.update(msgs => {
        const newMsgs = [...msgs];
        newMsgs[newMsgs.length - 1].text = "Sorry, I couldn't complete the analysis. Please try again.";
        return newMsgs;
      });
    } finally {
      this.loading.set(false);
    }
  }

  async sendMessage(): Promise<void> {
    const currentPrompt = this.prompt().trim();
    if (!currentPrompt || this.loading()) {
      return;
    }

    if (!this.blockchainService.isConnected()) {
      this.error.set("Please connect your wallet to continue.");
      return;
    }

    if (this.blockchainService.balance() < 1) {
      this.error.set("Insufficient DIAMOND balance. Please acquire more tokens to continue.");
      return;
    }

    this.error.set(null);
    this.messages.update(msgs => [...msgs, { sender: 'user', text: currentPrompt }]);
    this.prompt.set('');
    this.loading.set(true);
    
    // Add an empty AI message to start streaming into
    this.messages.update(msgs => [...msgs, { sender: 'ai', text: '' }]);

    try {
      const stream = this.geminiService.generateResponseStream(currentPrompt);
      for await (const chunk of stream) {
        this.messages.update(msgs => {
          const newMsgs = [...msgs];
          newMsgs[newMsgs.length - 1] = { 
            ...newMsgs[newMsgs.length - 1], 
            text: newMsgs[newMsgs.length - 1].text + chunk 
          };
          return newMsgs;
        });
      }
      this.blockchainService.debit(1);
    } catch (e) {
      const errorMessage = e instanceof Error ? e.message : 'An unknown error occurred.';
      this.error.set(`Error generating response: ${errorMessage}`);
      this.messages.update(msgs => {
        const newMsgs = [...msgs];
        newMsgs[newMsgs.length - 1].text = "Sorry, I encountered an error. Please try again.";
        return newMsgs;
      });
    } finally {
      this.loading.set(false);
    }
  }

  parseMarkdown(text: string): SafeHtml {
    if (typeof marked !== 'undefined') {
      const rawHtml = marked.parse(text);
      return this.sanitizer.bypassSecurityTrustHtml(rawHtml);
    }
    const escapedText = text.replace(/</g, '&lt;').replace(/>/g, '&gt;');
    return this.sanitizer.bypassSecurityTrustHtml(`<p>${escapedText}</p>`);
  }

  private scrollToBottom(): void {
    setTimeout(() => {
      const container = this.scrollContainer()?.nativeElement;
      if (container) {
        container.scrollTop = container.scrollHeight;
      }
    }, 0);
  }
}