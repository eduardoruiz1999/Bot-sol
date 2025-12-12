import { Component, ChangeDetectionStrategy, output, ElementRef, viewChild, AfterViewInit, OnDestroy, signal, inject, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Subscription } from 'rxjs';
import { OnchainTradeService, LiveTransaction } from '../../services/onchain-trade.service';
import { PoolInfoService } from '../../services/pool-info.service';
import { PriceFeedService } from '../../services/price-feed.service';
import { BlockchainService } from '../../services/blockchain.service';

// Declare the d3 variable to inform TypeScript that it's available globally
declare var d3: any;

const holderData = {
  name: 'DIAMOND',
  children: [
    {
      name: 'Top Holders',
      children: [
        { name: 'Whale Wallet 1', value: 45000, address: 'EaTj1V2qS2k9K3jF6L8P4H7sR9U2wZ5xY' },
        // Using the actual token address for the pool for consistency
        { name: 'DMT Pool', value: 38000, address: '5zJo2GzYRgiZw5j3SBNpuqVcGok35kT3ADwsw74yJWV6' },
        { name: 'Liquidity Pool', value: 32000, address: 'AquaLPiDa7s4a5t6u3v8w9x2y1z0c' },
        { name: 'Staking Contract', value: 21000, address: 'StkCnTRaCt8f9g6h4j2k1l3m5n7p' },
      ],
    },
    {
      name: 'Medium Holders',
      children: [
        { name: 'Trader A', value: 5500, address: '7mUaPsgX4y5z6a7b8c9d2e1f3' },
        { name: 'Trader B', value: 4800, address: '9vBwErXt1u2i3o4p5q6r7s8t' },
        { name: 'Trader C', value: 4500, address: 'C4dXhYzA7b8c9d1e2f3g4h5i' },
        { name: 'Early Investor', value: 8000, address: '2jFzNkqV5k6l7m8n9p0q2r4' },
      ],
    },
    {
      name: 'Small Holders',
      children: Array.from({ length: 150 }, (_, i) => ({
        name: `Retail Holder #${i + 1}`,
        value: Math.random() * 800 + 50,
        address: `SmL...H${i + 1}`,
      })),
    },
  ],
};

@Component({
  selector: 'app-token-analytics',
  templateUrl: './token-analytics.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule],
})
export class TokenAnalyticsComponent implements AfterViewInit, OnDestroy {
  private onchainTradeService = inject(OnchainTradeService);
  private poolInfoService = inject(PoolInfoService);
  private priceFeedService = inject(PriceFeedService);
  private blockchainService = inject(BlockchainService);

  closeModal = output<void>();
  chartContainer = viewChild<ElementRef<HTMLDivElement>>('chartContainer');

  // Live Feed State
  liveTransactions = signal<LiveTransaction[]>([]);
  connectionStatus = this.onchainTradeService.connectionStatus;
  
  // Pool Info State
  poolInfo = this.poolInfoService.poolInfo;
  poolLoading = this.poolInfoService.loading;
  poolError = this.poolInfoService.error;
  
  // Expose to template
  diamondTokenAddress = this.blockchainService.diamondTokenAddress;

  private tradeSubscription: Subscription | null = null;

  liquidityComposition = computed(() => {
      const info = this.poolInfo();
      const solPrice = this.priceFeedService.solPriceUsd();
      const dmtPrice = this.blockchainService.diamondPriceUsd();

      if (!info || !solPrice || !dmtPrice) {
          return { dmtPercent: 50, solPercent: 50 };
      }

      const dmtValue = info.pooledDmt * dmtPrice;
      const solValue = info.pooledSol * solPrice;
      const total = dmtValue + solValue;

      if (total === 0) {
          return { dmtPercent: 50, solPercent: 50 };
      }

      return {
          dmtPercent: (dmtValue / total) * 100,
          solPercent: (solValue / total) * 100
      };
  });

  ngAfterViewInit(): void {
    if (typeof d3 !== 'undefined' && this.chartContainer()) {
      this.createBubbleChart();
    } else {
      console.error('D3.js is not loaded or chart container not found.');
    }
    this.connectToFeed();
  }
  
  connectToFeed(): void {
      if (this.tradeSubscription) {
        this.tradeSubscription.unsubscribe();
      }

      this.onchainTradeService.connect();
      this.tradeSubscription = this.onchainTradeService.transactions$.subscribe(tx => {
          this.addTransaction(tx);
      });
  }

  ngOnDestroy(): void {
    this.onchainTradeService.disconnect();
    if (this.tradeSubscription) {
        this.tradeSubscription.unsubscribe();
    }
  }

  onClose(event: Event): void {
    if (event.target === event.currentTarget) {
      this.closeModal.emit();
    }
  }

  formatTimeAgo(date: Date): string {
    const seconds = Math.floor((new Date().getTime() - date.getTime()) / 1000);
    if (seconds < 5) return "just now";
    if (seconds < 60) return `${seconds}s ago`;
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `${minutes}m ago`;
    const hours = Math.floor(minutes / 60);
    return `${hours}h ago`;
  }

  private addTransaction(tx: LiveTransaction): void {
    this.liveTransactions.update(currentTxs => {
      const updatedTxs = [tx, ...currentTxs];
      // Keep the list from growing indefinitely
      if (updatedTxs.length > 20) {
        updatedTxs.pop();
      }
      return updatedTxs;
    });
  }

  private createBubbleChart(): void {
    const container = this.chartContainer()!.nativeElement;
    const width = container.clientWidth;
    const height = container.clientHeight;

    const pack = (data: any) => d3.pack()
        .size([width, height])
        .padding(3)
      (d3.hierarchy(data)
        .sum((d: any) => d.value)
        .sort((a: any, b: any) => b.value - a.value));

    const root = pack(holderData);
    let focus = root;
    let view: any;

    const color = d3.scaleLinear()
      .domain([0, 5])
      .range(["hsl(190,80%,80%)", "hsl(210,100%,20%)"])
      .interpolate(d3.interpolateHcl);

    const svg = d3.select(container).append("svg")
      .attr("viewBox", `-${width / 2} -${height / 2} ${width} ${height}`)
      .style("display", "block")
      .style("margin", "0 -14px")
      .style("background", 'transparent')
      .style("cursor", "pointer")
      .on("click", (event: any) => zoom(event, root));

    // Tooltip
    const tooltip = d3.select(container).append("div")
      .style("opacity", 0)
      .attr("class", "absolute p-2 text-xs bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-600 text-slate-800 dark:text-slate-200 rounded-md pointer-events-none shadow-lg")
      .style("transform", "translate(-50%, -100%)");

    const node = svg.append("g")
      .selectAll("circle")
      .data(root.descendants().slice(1))
      .join("circle")
        .attr("fill", (d: any) => d.children ? color(d.depth) : "#06b6d4")
        .attr("pointer-events", (d: any) => !d.children ? "none" : null)
        .on("mouseover", function(event: any, d: any) {
            d3.select(this).attr("stroke", "#fff");
            tooltip.style("opacity", 1)
                .html(`<strong>${d.data.name}</strong><br>Address: ${d.data.address || 'N/A'}<br>Amount: ${d.value?.toLocaleString() || 'N/A'} DIAMOND`);
        })
        .on("mousemove", function(event: any) {
            tooltip.style("left", (event.pageX - container.getBoundingClientRect().left) + "px")
                   .style("top", (event.pageY - container.getBoundingClientRect().top - 10) + "px");
        })
        .on("mouseout", function() {
            d3.select(this).attr("stroke", null);
            tooltip.style("opacity", 0);
        })
        .on("click", (event: any, d: any) => focus !== d && (zoom(event, d), event.stopPropagation()));

    const label = svg.append("g")
        .style("font", "12px sans-serif")
        .attr("pointer-events", "none")
        .attr("text-anchor", "middle")
      .selectAll("text")
      .data(root.descendants())
      .join("text")
        .style("fill-opacity", (d: any) => d.parent === root ? 1 : 0)
        .style("display", (d: any) => d.parent === root ? "inline" : "none")
        .style("fill", "#fff")
        .text((d: any) => d.data.name);

    zoomTo([root.x, root.y, root.r * 2]);

    function zoomTo(v: any) {
      const k = width / v[2];
      view = v;

      label.attr("transform", (d: any) => `translate(${(d.x - v[0]) * k},${(d.y - v[1]) * k})`);
      node.attr("transform", (d: any) => `translate(${(d.x - v[0]) * k},${(d.y - v[1]) * k})`);
      node.attr("r", (d: any) => d.r * k);
    }

    function zoom(event: any, d: any) {
      focus = d;

      const transition = svg.transition()
          .duration(event.altKey ? 7500 : 750)
          .tween("zoom", () => {
            const i = d3.interpolateZoom(view, [focus.x, focus.y, focus.r * 2]);
            return (t: any) => zoomTo(i(t));
          });

      label
        .filter(function(d: any) { return d.parent === focus || (this as any).style.display === "inline"; })
        .transition(transition)
          .style("fill-opacity", (d: any) => d.parent === focus ? 1 : 0)
          .on("start", function(d: any) { if (d.parent === focus) (this as any).style.display = "inline"; })
          .on("end", function(d: any) { if (d.parent !== focus) (this as any).style.display = "none"; });
    }
  }
}
