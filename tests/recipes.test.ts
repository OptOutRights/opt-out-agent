import path from 'node:path';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import YAML from 'yaml';
import { createRecipeValidator, validateRecipeFolder } from '../src/recipes/validate';

const recipesDir = path.resolve(__dirname, '../recipes');
const schema = JSON.parse(
  readFileSync(path.join(recipesDir, 'schema', 'recipe.schema.json'), 'utf8'),
) as object;
const validate = createRecipeValidator(schema);
const infotracer = YAML.parse(
  readFileSync(path.join(recipesDir, 'brokers', 'infotracer.yaml'), 'utf8'),
) as Record<string, unknown>;

describe('recipe validation', () => {
  it('accepts every recipe in recipes/brokers', () => {
    const { checked, problems } = validateRecipeFolder(recipesDir);
    expect(checked.length).toBeGreaterThan(0);
    expect(problems).toEqual([]);
  });

  it('rejects a recipe with a missing required field', () => {
    const broken = { ...infotracer };
    delete broken.status;
    expect(validate('infotracer.yaml', broken)).not.toEqual([]);
  });

  it('rejects a recipe whose id does not match its file name', () => {
    const problems = validate('somethingelse.yaml', infotracer);
    expect(problems.some((p) => p.message.includes('does not match'))).toBe(true);
  });
});
