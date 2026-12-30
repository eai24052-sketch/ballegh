export const KINDS = { road: 'حفرة في الطريق', light: 'إنارة معطلة', water: 'تسرب مياه', waste: 'نفايات متراكمة', tree: 'شجرة ساقطة' } as const;
export type Kind = keyof typeof KINDS;
export const STATUS = { received: 'وصل البلاغ', assigned: 'الفرقة في الطريق', fixed: 'أُصلح', rejected: 'غير صالح' } as const;
export type Status = keyof typeof STATUS;
export const MAP = { width: 1000, height: 640 };
export const DUPLICATE_RADIUS = 40;

const NEXT: Record<Status, Status[]> = { received: ['assigned', 'rejected'], assigned: ['fixed'], fixed: [], rejected: [] };
export const canMove = (from: Status, to: Status) => NEXT[from].includes(to);
export const nextSteps = (from: Status) => NEXT[from];

export function nearest<T extends { x: number; y: number }>(point: { x: number; y: number }, items: T[], radius = DUPLICATE_RADIUS) {
  let best: { item: T; distance: number } | null = null;
  for (const item of items) {
    const distance = Math.hypot(item.x - point.x, item.y - point.y);
    if (distance <= radius && (!best || distance < best.distance)) best = { item, distance };
  }
  return best?.item ?? null;
}

/** People affected and days waiting raise a report; leaks and fallen trees start higher */
export const priority = (kind: Kind, votes: number, ageDays: number) =>
  ({ water: 5, tree: 5, road: 3, light: 2, waste: 2 })[kind] + Math.log2(votes + 1) * 2 + Math.min(ageDays, 14) * 0.5;
