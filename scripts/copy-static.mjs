// Copies non-TypeScript files (HTML, CSS) from src/renderer to dist/src/renderer.
import { cpSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const from = 'src/renderer';
const to = 'dist/src/renderer';
for (const name of readdirSync(from)) {
  if (name.endsWith('.html') || name.endsWith('.css')) {
    cpSync(join(from, name), join(to, name));
  }
}
