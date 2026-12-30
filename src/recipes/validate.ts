import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import Ajv2020 from 'ajv/dist/2020';
import addFormats from 'ajv-formats';
import YAML from 'yaml';

export interface RecipeProblem {
  file: string;
  message: string;
}

/** Checks one parsed recipe against the schema and its file name. */
export function createRecipeValidator(schema: object) {
  const ajv = new Ajv2020({ allErrors: true, strict: true, strictRequired: false });
  addFormats(ajv);
  const check = ajv.compile(schema);

  return (file: string, recipe: unknown): RecipeProblem[] => {
    const problems: RecipeProblem[] = [];
    if (!check(recipe)) {
      for (const err of check.errors ?? []) {
        problems.push({ file, message: `${err.instancePath || '/'} ${err.message ?? ''}`.trim() });
      }
    }
    const id = (recipe as { id?: unknown } | null)?.id;
    if (typeof id === 'string' && `${id}.yaml` !== file) {
      problems.push({ file, message: `id "${id}" does not match the file name` });
    }
    return problems;
  };
}

/** Validates every file in <recipesDir>/brokers against <recipesDir>/schema/recipe.schema.json. */
export function validateRecipeFolder(recipesDir: string): {
  checked: string[];
  problems: RecipeProblem[];
} {
  const schema = JSON.parse(
    readFileSync(path.join(recipesDir, 'schema', 'recipe.schema.json'), 'utf8'),
  ) as object;
  const validate = createRecipeValidator(schema);
  const brokersDir = path.join(recipesDir, 'brokers');

  const checked: string[] = [];
  const problems: RecipeProblem[] = [];
  for (const file of readdirSync(brokersDir).sort()) {
    if (!file.endsWith('.yaml')) {
      problems.push({ file, message: 'recipe files must end in .yaml' });
      continue;
    }
    checked.push(file);
    let recipe: unknown;
    try {
      recipe = YAML.parse(readFileSync(path.join(brokersDir, file), 'utf8'));
    } catch (error) {
      problems.push({ file, message: `not valid YAML: ${(error as Error).message}` });
      continue;
    }
    problems.push(...validate(file, recipe));
  }
  return { checked, problems };
}
