import { estimateNutrition } from './nutrition';
import type { CalorieProfile, Nutrition, PlanEntry, Recipe } from './types';

/** Multipliers on resting energy for how active a normal week is (the usual published factors). */
const ACTIVITY: Record<CalorieProfile['activity'], number> = { low: 1.2, light: 1.375, medium: 1.55, high: 1.725 };
const AIM: Record<CalorieProfile['aim'], number> = { lose: -500, keep: 0, gain: 300 };

export function validProfile(p: Partial<CalorieProfile>): p is CalorieProfile {
  return (
    (p.sex === 'f' || p.sex === 'm') &&
    !!p.activity &&
    !!p.aim &&
    !!p.age && p.age >= 15 && p.age <= 100 &&
    !!p.heightCm && p.heightCm >= 120 && p.heightCm <= 230 &&
    !!p.weightKg && p.weightKg >= 35 && p.weightKg <= 250
  );
}

/**
 * Daily energy for an adult: resting energy by the Mifflin-St Jeor equation, times an activity
 * factor, shifted for the aim and rounded to 50. Never suggests less than 1200 (women) or
 * 1500 (men): below that a plan needs a professional, not an app.
 */
export function dailyKcal(p: CalorieProfile): number {
  const resting = 10 * p.weightKg + 6.25 * p.heightCm - 5 * p.age + (p.sex === 'm' ? 5 : -161);
  const target = resting * ACTIVITY[p.activity] + AIM[p.aim];
  return Math.max(p.sex === 'm' ? 1500 : 1200, Math.round(target / 50) * 50);
}

export interface DayNutrition extends Nutrition {
  /** Planned meals that could not be counted at all (a note, or a recipe with no usable amounts). */
  uncounted: number;
  /** True when some counted recipe had ingredients the estimate left out, so the sum runs low. */
  partial: boolean;
}

/** One serving of a recipe: the source's figures when it has them, otherwise the estimate. */
export function servingNutrition(r: Recipe): { n: Nutrition; partial: boolean } | undefined {
  if (r.nutrition) return { n: r.nutrition, partial: false };
  const e = estimateNutrition(r.ingredients, r.servings);
  // Under half the ingredients recognised is a guess, not an estimate.
  if (e.counted === 0 || e.counted * 2 < e.considered) return undefined;
  return { n: e.perServing, partial: e.missing.length > 0 };
}

/** What one person eats on a planned day: one serving of each planned recipe. */
export function dayNutrition(entries: PlanEntry[], byId: Map<string, Recipe>): DayNutrition {
  const out: DayNutrition = { kcal: 0, protein: 0, carbs: 0, fat: 0, uncounted: 0, partial: false };
  for (const e of entries) {
    const r = e.recipeId ? byId.get(e.recipeId) : undefined;
    const s = r ? servingNutrition(r) : undefined;
    if (!s) {
      out.uncounted++;
      continue;
    }
    out.kcal += s.n.kcal;
    out.protein += s.n.protein;
    out.carbs += s.n.carbs;
    out.fat += s.n.fat;
    if (s.partial) out.partial = true;
  }
  out.kcal = Math.round(out.kcal);
  out.protein = Math.round(out.protein);
  out.carbs = Math.round(out.carbs);
  out.fat = Math.round(out.fat);
  return out;
}
