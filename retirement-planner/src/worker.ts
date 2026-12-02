import { findSafeSpending, retirementCurves, runMonteCarlo } from './engine/montecarlo';
import type { Plan } from './engine/types';

export interface WorkerRequest {
  id: number;
  kind: 'mc' | 'safe' | 'ages';
  plan: Plan;
  year: number;
}

self.onmessage = (e: MessageEvent<WorkerRequest>) => {
  const { id, kind, plan, year } = e.data;
  const result =
    kind === 'mc' ? runMonteCarlo(plan, year, 1000) : kind === 'safe' ? findSafeSpending(plan, year, 0.9) : retirementCurves(plan, year);
  self.postMessage({ id, kind, result });
};
