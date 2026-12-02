import { findSafeSpending, runMonteCarlo } from './engine/montecarlo';
import type { Plan } from './engine/types';

export interface WorkerRequest {
  id: number;
  kind: 'mc' | 'safe';
  plan: Plan;
  year: number;
}

self.onmessage = (e: MessageEvent<WorkerRequest>) => {
  const { id, kind, plan, year } = e.data;
  const result = kind === 'mc' ? runMonteCarlo(plan, year, 1000) : findSafeSpending(plan, year, 0.9);
  self.postMessage({ id, kind, result });
};
