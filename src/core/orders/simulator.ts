// REQ:M2
// REQ:G3
export const ORDER_STATES = [
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'CANCELLED',
] as const;

export type OrderStatus = (typeof ORDER_STATES)[number];

export const LIFECYCLE_SEQUENCE = [
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
] as const;

export const CANCELLABLE_STATES = new Set<OrderStatus>([
  'PLACED',
  'ACCEPTED',
  'PREPARING',
]);

export const STATUS_SCHEDULE_SECONDS: Record<(typeof LIFECYCLE_SEQUENCE)[number], number> = {
  PLACED: 0,
  ACCEPTED: 15,
  PREPARING: 40,
  OUT_FOR_DELIVERY: 80,
  DELIVERED: 120,
};

export const STATUS_NOTES: Record<OrderStatus, string> = {
  PLACED: 'Order sent to restaurant',
  ACCEPTED: 'Restaurant confirmed your order',
  PREPARING: 'Chef is preparing your meal',
  OUT_FOR_DELIVERY: 'Rider picked up your order',
  DELIVERED: 'Order delivered — enjoy!',
  CANCELLED: 'Order cancelled by user',
};

const PROGRESS_MAP: Record<OrderStatus, number> = {
  PLACED: 15,
  ACCEPTED: 35,
  PREPARING: 60,
  OUT_FOR_DELIVERY: 85,
  DELIVERED: 100,
  CANCELLED: 0,
};

export function canCancelStatus(status: OrderStatus): boolean {
  return CANCELLABLE_STATES.has(status);
}

export function getProgressPct(status: OrderStatus): number {
  return PROGRESS_MAP[status];
}

export function computeTargetStatus(
  placedAt: Date,
  speedFactor: number,
  currentStatus: OrderStatus,
  now: Date,
): OrderStatus {
  if (currentStatus === 'CANCELLED' || currentStatus === 'DELIVERED') {
    return currentStatus;
  }

  const safeFactor = speedFactor > 0 ? speedFactor : 1;
  const elapsedSeconds = Math.max(0, (now.getTime() - placedAt.getTime()) / 1000) * safeFactor;

  let target: OrderStatus = 'PLACED';
  for (const stage of LIFECYCLE_SEQUENCE) {
    if (elapsedSeconds >= STATUS_SCHEDULE_SECONDS[stage]) {
      target = stage;
    }
  }

  // Never move backwards if manually advanced via demo endpoint
  const currentIdx = LIFECYCLE_SEQUENCE.indexOf(currentStatus);
  const targetIdx = LIFECYCLE_SEQUENCE.indexOf(target);
  return targetIdx > currentIdx ? target : currentStatus;
}

export interface MissingTransition {
  status: (typeof LIFECYCLE_SEQUENCE)[number];
  note: string;
  occurredAt: Date;
}

export function getMissingTransitions(
  currentStatus: OrderStatus,
  targetStatus: OrderStatus,
  placedAt: Date,
  speedFactor: number,
): MissingTransition[] {
  if (currentStatus === 'CANCELLED' || targetStatus === 'CANCELLED') return [];

  const currentIdx = LIFECYCLE_SEQUENCE.indexOf(currentStatus);
  const targetIdx = LIFECYCLE_SEQUENCE.indexOf(targetStatus);
  if (targetIdx <= currentIdx) return [];

  const safeFactor = speedFactor > 0 ? speedFactor : 1;
  const transitions: MissingTransition[] = [];
  for (let i = currentIdx + 1; i <= targetIdx; i++) {
    const status = LIFECYCLE_SEQUENCE[i]!;
    const offsetMs = (STATUS_SCHEDULE_SECONDS[status] / safeFactor) * 1000;
    transitions.push({
      status,
      note: STATUS_NOTES[status],
      occurredAt: new Date(placedAt.getTime() + offsetMs),
    });
  }
  return transitions;
}

export function getNextStatus(currentStatus: OrderStatus): OrderStatus | null {
  if (currentStatus === 'CANCELLED' || currentStatus === 'DELIVERED') return null;
  const idx = LIFECYCLE_SEQUENCE.indexOf(currentStatus);
  return LIFECYCLE_SEQUENCE[idx + 1] ?? null;
}

export function getNextStatusEtaSeconds(
  placedAt: Date,
  speedFactor: number,
  currentStatus: OrderStatus,
  now: Date,
): number | null {
  const next = getNextStatus(currentStatus);
  if (!next || next === 'CANCELLED') return null;

  const safeFactor = speedFactor > 0 ? speedFactor : 1;
  const targetMs = placedAt.getTime() + (STATUS_SCHEDULE_SECONDS[next] / safeFactor) * 1000;
  return Math.max(0, Math.ceil((targetMs - now.getTime()) / 1000));
}
