import { Injectable, signal, effect } from '@angular/core';

export type SolanaCluster = 'mainnet-beta' | 'devnet';

const CLUSTER_STORAGE_KEY = 'diamond-ai-cluster';

@Injectable({
  providedIn: 'root',
})
export class NetworkStateService {
  cluster = signal<SolanaCluster>(this.loadCluster());

  constructor() {
    // This effect automatically persists the cluster selection to localStorage
    // whenever the signal's value changes.
    effect(() => {
      this.saveCluster(this.cluster());
    });
  }

  private loadCluster(): SolanaCluster {
    try {
      const storedCluster = localStorage.getItem(CLUSTER_STORAGE_KEY);
      if (storedCluster === 'mainnet-beta' || storedCluster === 'devnet') {
        return storedCluster;
      }
    } catch (e) {
      console.error('Could not load cluster from localStorage:', e);
    }
    return 'devnet'; // Default to devnet
  }

  private saveCluster(cluster: SolanaCluster): void {
    try {
      localStorage.setItem(CLUSTER_STORAGE_KEY, cluster);
    } catch (e) {
      console.error('Could not save cluster to localStorage:', e);
    }
  }

  switchCluster(cluster: SolanaCluster): void {
    if (this.cluster() !== cluster) {
        this.cluster.set(cluster);
    }
  }
}
