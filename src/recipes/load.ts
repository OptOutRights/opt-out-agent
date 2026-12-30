import { readFileSync } from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import { validateRecipeFolder } from './validate';
import type { RecipeForPlan } from '../plan/plan';

/**
 * Loads every valid recipe from <recipesDir>/brokers. Invalid recipes are left
 * out and reported, so one broken file can't stop the app.
 */
export function loadRecipes(recipesDir: string): { recipes: RecipeForPlan[]; skipped: string[] } {
  const { checked, problems } = validateRecipeFolder(recipesDir);
  const broken = new Set(problems.map((p) => p.file));
  const recipes = checked
    .filter((file) => !broken.has(file))
    .map(
      (file) =>
        YAML.parse(readFileSync(path.join(recipesDir, 'brokers', file), 'utf8')) as RecipeForPlan,
    );
  return { recipes, skipped: [...broken] };
}
