import { lessons } from './lessons.ts';
export type LessonProgress = {
  explored: boolean;
  attempts: number;
  correct: boolean;
  completed: boolean;
};
export type CourseProgress = { active: string; records: Record<string, LessonProgress> };
export const emptyRecord: LessonProgress = {
  explored: false,
  attempts: 0,
  correct: false,
  completed: false,
};
const key = 'phaseform:course:v1';
export function readProgress(storage: Pick<Storage, 'getItem'>): CourseProgress {
  const initial = { active: lessons[0].id, records: {} };
  const raw = storage.getItem(key);
  if (!raw) return initial;
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return initial;
  }
  if (!data || typeof data !== 'object') return initial;
  const records: Record<string, LessonProgress> = {};
  for (const l of lessons) {
    const r = data.records?.[l.id];
    if (
      r &&
      typeof r.explored === 'boolean' &&
      Number.isInteger(r.attempts) &&
      r.attempts >= 0 &&
      typeof r.correct === 'boolean' &&
      typeof r.completed === 'boolean'
    )
      records[l.id] = { ...r, completed: r.explored && r.correct && r.completed };
  }
  return { active: lessons.some((l) => l.id === data.active) ? data.active : initial.active, records };
}
export function writeProgress(p: CourseProgress, storage: Pick<Storage, 'setItem'>) {
  storage.setItem(key, JSON.stringify(p));
}

export function summarizeProgress(progress: CourseProgress) {
  const records = Object.values(progress.records);
  return {
    explored: records.filter((record) => record.explored).length,
    passed: records.filter((record) => record.correct).length,
    attempts: records.reduce((total, record) => total + record.attempts, 0),
    next: lessons.find(
      (lesson) =>
        !progress.records[lesson.id]?.completed &&
        lesson.prerequisites.every((id) => progress.records[id]?.completed),
    ),
  };
}
