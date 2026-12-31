import type { RngState } from '@core/types/common';

export interface Rng {
  state: RngState;
  next(): number;
}
