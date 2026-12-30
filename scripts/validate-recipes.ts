// Checks every recipe in recipes/brokers against the schema. Used in CI.
import path from 'node:path';
import { validateRecipeFolder } from '../src/recipes/validate';

const recipesDir = path.resolve(__dirname, '../../recipes');
const { checked, problems } = validateRecipeFolder(recipesDir);

for (const file of checked) {
  const own = problems.filter((p) => p.file === file);
  console.log(own.length === 0 ? `OK    ${file}` : `FAIL  ${file}`);
  for (const p of own) console.log(`      ${p.message}`);
}
for (const p of problems.filter((p) => !checked.includes(p.file))) {
  console.log(`FAIL  ${p.file}\n      ${p.message}`);
}

if (problems.length > 0) process.exit(1);
console.log(`\nAll ${checked.length} recipes are valid.`);
