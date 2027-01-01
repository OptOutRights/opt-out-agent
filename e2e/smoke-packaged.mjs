// Opens the packaged app and checks the first two screens. Sends nothing to any site.
import { _electron as electron } from 'playwright';
const exe = process.argv[2];
if (!exe)
  throw new Error('Usage: node e2e/smoke-packaged.mjs <path to the packaged app executable>');
const app = await electron.launch({ executablePath: exe });
const win = await app.firstWindow();
await win.waitForSelector('#profile-form');
console.log('title:', await win.title(), '| version:', (await win.textContent('#version'))?.trim());
await win.fill('input[name=first_name]', 'Ada');
await win.fill('input[name=last_name]', 'Example');
await win.fill('input[name=email]', 'mask@relay.example');
await win.click('#profile-form button[type=submit]');
await win.waitForSelector('#screen-plan:not([hidden])');
const text = await win.textContent('#screen-plan');
for (const n of ['USPhonebook', 'PeopleSearchNow', 'InfoTracer', 'Google']) {
  const ok = text.includes(n);
  console.log(ok ? 'PASS' : 'FAIL', n, ok ? 'is in the search plan' : 'is missing');
  if (!ok) process.exitCode = 1;
}
await app.close();
