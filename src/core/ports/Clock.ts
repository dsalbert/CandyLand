export interface Clock {
  nowIso(): string;
  nowMs(): number;
}
