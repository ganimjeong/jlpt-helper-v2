export type SrsRating = 'again' | 'hard' | 'good' | 'easy';

export interface SrsRecord {
  id: string;
  intervalDays: number;
  ease: number;
  reps: number;
  lapses: number;
  dueAt: number; // timestamp ms
  lastRating?: SrsRating;
}

export type SrsMap = Record<string, SrsRecord>;

const STORAGE_KEY = 'kotoba_n1_srs_v1';

export function loadSrsMap(): SrsMap {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as SrsMap) : {};
  } catch {
    return {};
  }
}

export function saveSrsMap(map: SrsMap): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore quota errors
  }
}

export function reviewCard(prev: SrsRecord | undefined, id: string, rating: SrsRating): SrsRecord {
  const now = Date.now();
  const base: SrsRecord = prev ?? {
    id,
    intervalDays: 0,
    ease: 2.5,
    reps: 0,
    lapses: 0,
    dueAt: now,
  };

  const MINUTE = 60 * 1000;
  const DAY = 24 * 60 * 60 * 1000;

  if (rating === 'again') {
    return {
      ...base,
      intervalDays: 0,
      ease: Math.max(1.3, base.ease - 0.2),
      reps: 0,
      lapses: base.lapses + 1,
      dueAt: now + 1 * MINUTE,
      lastRating: rating,
    };
  }

  if (rating === 'hard') {
    const nextDays = base.reps === 0 ? 0.01 : Math.max(1, Math.round(base.intervalDays * 1.2));
    return {
      ...base,
      intervalDays: nextDays,
      ease: Math.max(1.3, base.ease - 0.15),
      reps: base.reps + 1,
      dueAt: base.reps === 0 ? now + 10 * MINUTE : now + nextDays * DAY,
      lastRating: rating,
    };
  }

  if (rating === 'good') {
    const nextDays =
      base.reps === 0 ? 1 : base.reps === 1 ? 3 : Math.max(1, Math.round(base.intervalDays * base.ease));
    return {
      ...base,
      intervalDays: nextDays,
      reps: base.reps + 1,
      dueAt: now + nextDays * DAY,
      lastRating: rating,
    };
  }

  // easy
  const nextDays =
    base.reps === 0 ? 4 : Math.max(2, Math.round(base.intervalDays * base.ease * 1.3));
  return {
    ...base,
    intervalDays: nextDays,
    ease: Math.min(3.2, base.ease + 0.15),
    reps: base.reps + 1,
    dueAt: now + nextDays * DAY,
    lastRating: rating,
  };
}

export function getMasteryLevel(rec: SrsRecord | undefined): 'new' | 'learning' | 'mastered' {
  if (!rec) return 'new';
  if (rec.reps >= 2 && rec.intervalDays >= 3) return 'mastered';
  return 'learning';
}

export function formatNextDue(rec: SrsRecord | undefined): string {
  if (!rec) return '새 카드';
  const diff = rec.dueAt - Date.now();
  if (diff <= 0) return '복습 필요';
  const mins = Math.round(diff / 60000);
  if (mins < 60) return `${mins}분 후`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}시간 후`;
  return `${Math.round(hours / 24)}일 후`;
}
