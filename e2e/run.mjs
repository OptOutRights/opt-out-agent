// End-to-end test: drives the real app through the whole version 1 path
// against a pretend broker on this computer. Run with: npm run test:e2e

import { _electron as electron } from 'playwright';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { startFakeBroker, testRecipe } from './fake-broker.mjs';

const root = path.resolve(import.meta.dirname, '..');
let failures = 0;
const check = (ok, message) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${message}`);
  if (!ok) failures++;
};

const broker = await startFakeBroker();
const work = mkdtempSync(path.join(tmpdir(), 'opt-out-agent-e2e-'));
const recipes = path.join(work, 'recipes');
const userData = path.join(work, 'user-data');
mkdirSync(path.join(recipes, 'brokers'), { recursive: true });
cpSync(path.join(root, 'recipes', 'schema'), path.join(recipes, 'schema'), { recursive: true });
writeFileSync(path.join(recipes, 'brokers', 'testbroker.yaml'), testRecipe(broker.port));

const app = await electron.launch({
  args: [root],
  cwd: root,
  env: { ...process.env, OPT_OUT_AGENT_RECIPES: recipes, OPT_OUT_AGENT_USER_DATA: userData },
});
try {
  const win = await app.firstWindow();
  const statusOf = (selector) => win.textContent(selector);

  await win.fill('input[name=first_name]', 'Ada');
  await win.fill('input[name=last_name]', 'Lee');
  await win.fill('input[name=email]', 'mask@relay.example');
  await win.fill('input[name=city]', 'Oakland');
  await win.selectOption('select[name=state]', 'CA');
  await win.selectOption('select[name=age]', '30-39');
  await win.click('#profile-form button[type=submit]');
  await win.waitForSelector('#screen-plan:not([hidden])');
  for (const id of ['google', 'bing']) await win.uncheck(`.site[data-site-id=${id}] .site-box`);
  await win.click('#plan-approve');

  await win.waitForSelector('#listing-list .listing', { timeout: 60_000 });
  const levels = await win.$$eval('#listing-list .listing', (cards) =>
    cards.map((c) => c.className.split(' ').pop()),
  );
  check(levels.join() === 'likely,unlikely,unlikely', `match levels: ${levels.join(', ')}`);

  await win.click('#results-continue');
  await win.waitForSelector('#screen-removal:not([hidden])');
  const approve = await win.$$eval('.approve-box', (boxes) => boxes.map((b) => b.dataset.key));
  check(approve.join() === 'email', 'only the email needs approval');

  await win.click('#removal-list button.primary');
  await win.waitForFunction(() => document.querySelector('#removal-list .status').textContent);
  check((await statusOf('#removal-list .status')).includes('requires'), 'blocked until approved');
  check(broker.state.forms.length === 0, 'nothing sent before approval');

  await win.check('.approve-box[data-key=email]');
  await win.click('#removal-list button.primary');
  await win.waitForFunction(
    () => document.querySelector('#removal-list .status').className.includes('sent'),
    null,
    { timeout: 60_000 },
  );
  check(
    JSON.stringify(broker.state.forms) ===
      '[{"f":"Ada","l":"Lee","e":"mask@relay.example","s":"CA"}]',
    `broker received exactly the approved details: ${JSON.stringify(broker.state.forms)}`,
  );

  const link = '#removal-list .after input[type=url]';
  const message = '#removal-list .after p.muted';
  await win.fill(link, 'https://evil.example/confirm');
  await win.click('#removal-list .after button');
  await win.waitForFunction((s) => document.querySelector(s).textContent, message);
  check((await statusOf(message)).includes("isn't from"), 'a link from another site is refused');
  await win.fill(link, `http://127.0.0.1:${broker.port}/confirm?t=1`);
  await win.click('#removal-list .after button');
  await win.waitForFunction(
    (s) => document.querySelector(s).textContent.includes('opened'),
    message,
  );
  check(broker.state.removed, 'the confirmation link was opened');

  await win.click('#removal-done');
  await win.waitForSelector('#screen-track:not([hidden])');
  const saved = path.join(userData, 'tracked-requests.enc');
  check(!existsSync(saved), 'nothing saved before opting in');
  await win.click('#track-on');
  await win.waitForFunction(() =>
    document.querySelector('#track-status').textContent.includes('on'),
  );
  check(
    existsSync(saved) && !readFileSync(saved).toString('latin1').includes('Ada'),
    'saved encrypted',
  );
  await win.click('#track-recheck');
  await win.waitForFunction(
    () => document.querySelector('#track-status').textContent === 'Check finished.',
    null,
    { timeout: 60_000 },
  );
  check((await statusOf('#track-list')).includes('Removed'), 're-check shows the listing removed');

  await win.click('#track-delete');
  await win.waitForFunction(() => !document.querySelector('#track-optin').hidden);
  check(!existsSync(saved), 'delete removes the saved file');
  await win.click('#start-over');
  await win.waitForSelector('#screen-profile:not([hidden])');
  check((await win.inputValue('input[name=first_name]')) === '', 'session forgotten');
} finally {
  await app.close();
  broker.close();
  rmSync(work, { recursive: true, force: true });
}

console.log(failures === 0 ? '\nAll end-to-end checks passed.' : `\n${failures} check(s) failed.`);
process.exit(failures === 0 ? 0 : 1);
