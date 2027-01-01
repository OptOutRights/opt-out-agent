// "Like a human" test: opens the real app window and goes through every screen
// the way a person would. It finds buttons and boxes by the words on screen
// (not by code names), types at typing speed, pauses so you can watch, and
// takes a screenshot of every step.
//
// It only talks to pretend brokers on this computer. Links the app would open
// in your own browser are recorded instead of opened.
//
// Run with:    npm run test:human
// Watch slower: HUMAN_PAUSE=1500 npm run test:human
// Report:      e2e-report/report.md and one screenshot per step.

import { _electron as electron } from 'playwright';
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { checkRecipe, startFakeBroker, testRecipe } from './fake-broker.mjs';

const root = path.resolve(import.meta.dirname, '..');
const pause = Number(process.env.HUMAN_PAUSE ?? 500);
const reportDir = path.join(root, 'e2e-report');
rmSync(reportDir, { recursive: true, force: true });
mkdirSync(reportDir, { recursive: true });

// Pretend brokers, plus the real broker directory so search engine buttons
// and pasted links behave as they do for real users.
const broker = await startFakeBroker();
const work = mkdtempSync(path.join(tmpdir(), 'opt-out-agent-human-'));
const recipes = path.join(work, 'recipes');
mkdirSync(path.join(recipes, 'brokers'), { recursive: true });
cpSync(path.join(root, 'recipes', 'schema'), path.join(recipes, 'schema'), { recursive: true });
cpSync(path.join(root, 'recipes', 'directory.json'), path.join(recipes, 'directory.json'));
writeFileSync(path.join(recipes, 'brokers', 'testbroker.yaml'), testRecipe(broker.port));
writeFileSync(path.join(recipes, 'brokers', 'checkbroker.yaml'), checkRecipe(broker.port));

const app = await electron.launch({
  args: [root],
  cwd: root,
  env: {
    ...process.env,
    OPT_OUT_AGENT_RECIPES: recipes,
    OPT_OUT_AGENT_USER_DATA: path.join(work, 'user-data'),
  },
});
await app.evaluate(({ shell }) => {
  globalThis.opened = [];
  shell.openExternal = async (url) => {
    globalThis.opened.push(url);
  };
});
const lastOpened = async () => (await app.evaluate(() => globalThis.opened)).at(-1) ?? '';
const win = await app.firstWindow();
await win.setViewportSize({ width: 1100, height: 900 }).catch(() => {});

// ---- Step runner: each step acts, then checks what a person would see ----

const results = [];
let stopped = false;
async function step(name, action) {
  const n = String(results.length + 1).padStart(2, '0');
  if (stopped) {
    results.push({ n, name, status: 'SKIPPED', note: 'an earlier step failed' });
    console.log(`SKIP ${n} ${name}`);
    return;
  }
  const started = Date.now();
  let status = 'PASS';
  let note;
  try {
    note = (await action()) ?? '';
  } catch (error) {
    status = 'FAIL';
    note = String(error.message ?? error).split('\n')[0];
    stopped = true;
  }
  const shot = `${n}-${name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 50)}.png`;
  await win.screenshot({ path: path.join(reportDir, shot), fullPage: true }).catch(() => {});
  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  results.push({ n, name, status, note, shot, seconds });
  console.log(`${status} ${n} ${name}${note ? ` (${note})` : ''}`);
  await win.waitForTimeout(pause);
}
const expectText = async (text, timeout = 15_000) => {
  // Only text a person can see: hidden screens also contain some of the same words.
  await win.getByText(text).filter({ visible: true }).first().waitFor({ timeout });
};
const button = (name) => win.getByRole('button', { name }).filter({ visible: true }).first();
const type = async (label, text) => {
  const box = win.getByLabel(label, { exact: false }).first();
  await box.click();
  await box.pressSequentially(text, { delay: 40 });
};
const ensure = (ok, message) => {
  if (!ok) throw new Error(message);
};

// ---- The journey ----

try {
  await step('App opens on "Your details"', async () => {
    await expectText('Your details');
  });

  await step('Type my details', async () => {
    await type('First name', 'Ada');
    await type('Last name', 'Lee');
    await type('Email', 'mask@relay.example');
    await type('City', 'Oakland');
    await win.getByLabel('State', { exact: false }).first().selectOption('CA');
    await win.getByLabel('Age', { exact: false }).first().selectOption('30-39');
  });

  await step('Continue to the search plan', async () => {
    await button('Continue to search plan').click();
    await expectText('Search plan');
    for (const site of ['Test Broker', 'Check Broker', 'Google', 'Bing']) await expectText(site);
    return 'all four sites listed';
  });

  await step('Untick Bing, then approve and search', async () => {
    await win.getByRole('checkbox', { name: /Bing/ }).uncheck();
    await button('Approve and search').click();
    await expectText('Search finished', 60_000);
  });

  await step('See the results summary', async () => {
    await expectText('Test Broker:');
    await expectText('3 results found');
    await expectText('This site showed a check');
    return 'Test Broker: 3 results, Check Broker: check';
  });

  await step('Check loops: search Check Broker in my own browser', async () => {
    await button('Search in my own browser instead').click();
    await expectText('If the check keeps coming back');
    const url = await lastOpened();
    ensure(url.includes('/checked/ada-lee'), `opened ${url}`);
    return 'opened the same search in the browser';
  });

  await step('Search 10 broker sites on Google', async () => {
    await button(/Search 10 broker sites on Google/).click();
    await expectText('group 2 of');
    const url = decodeURIComponent(await lastOpened());
    ensure(url.startsWith('https://www.google.com/search?q="Ada Lee"'), `opened ${url}`);
    ensure(url.includes('site:'), 'query is not limited to broker sites');
    return `${url.match(/site:/g).length} broker sites in the query`;
  });

  await step('Paste a link I found on another broker', async () => {
    await win.getByLabel('Link to a page about you').fill('https://www.spokeo.com/Ada-Lee');
    await button('Check this link').click();
    await expectText('Spokeo is in the broker directory');
    await button("Open Spokeo's opt-out page in my browser").click();
    await win.waitForTimeout(200);
    const url = await lastOpened();
    ensure(url.startsWith('https://www.spokeo.com/'), `opened ${url}`);
    return url;
  });

  await step('Review matches: the likely one is pre-ticked "That\'s me"', async () => {
    await expectText('Which of these are you?');
    const first = win.locator('.listing').first();
    ensure((await first.textContent()).includes('Likely you'), 'first card is not "Likely you"');
    ensure(await first.getByRole('radio', { name: "That's me" }).isChecked(), 'not pre-ticked');
    const others = await win.locator('.listing').count();
    return `${others} listings shown`;
  });

  await step('Continue to removal and see what the form will receive', async () => {
    await button('Continue to removal').click();
    await expectText('The form will receive:');
    await expectText('mask@relay.example');
  });

  await step('Try to send without approving my email', async () => {
    await button('Approve and send').click();
    await expectText('This form requires');
    ensure(broker.state.forms.length === 0, 'something was sent before approval');
    return 'blocked, nothing sent';
  });

  await step('Approve my email and send', async () => {
    await win.getByRole('checkbox', { name: /Email/ }).check();
    await button('Approve and send').click();
    await expectText('accepted the request', 60_000);
    const sent = JSON.stringify(broker.state.forms);
    ensure(sent === '[{"f":"Ada","l":"Lee","e":"mask@relay.example","s":"CA"}]', sent);
    return `broker received ${sent}`;
  });

  await step('Paste the confirmation link from my email', async () => {
    await win
      .getByPlaceholder('Paste the confirmation link here')
      .fill(`http://127.0.0.1:${broker.port}/confirm?t=1`);
    await button('Open link').click();
    await expectText('opened');
    ensure(broker.state.removed, 'the broker did not get the confirmation');
  });

  await step('Fallback: use my own browser and Copy a detail', async () => {
    await button('Use my own browser instead').click();
    await expectText('The form opened in your browser');
    ensure((await lastOpened()).includes('/optout'), 'the form was not opened');
    await win.locator('.copy-panel li', { hasText: 'Email' }).getByRole('button').click();
    const copied = await app.evaluate(({ clipboard }) => clipboard.readText());
    ensure(copied === 'mask@relay.example', `clipboard has ${copied}`);
    return 'form opened, email copied';
  });

  await step('Go to tracking', async () => {
    await button('Done: tracking and wipe').click();
    await expectText('Keep track of your requests');
  });

  await step('Turn on tracking', async () => {
    await button('Turn on tracking').click();
    await expectText('Check now');
  });

  await step('Check now: the listing is removed', async () => {
    await button('Check now').click();
    await expectText('Removed', 60_000);
  });

  await step('Delete everything saved', async () => {
    await button('Delete everything saved').click();
    await expectText('Turn on tracking');
  });

  await step('Finish and forget this session', async () => {
    await win.locator('#start-over').click();
    await expectText('Your details');
    const first = await win.getByLabel('First name').inputValue();
    ensure(first === '', `first name still shows "${first}"`);
    return 'back to an empty form';
  });
} finally {
  await app.close();
  broker.close();
  rmSync(work, { recursive: true, force: true });
}

// ---- Report ----

const failed = results.filter((r) => r.status === 'FAIL').length;
const lines = [
  '# Human-style test report',
  '',
  `${results.length - failed - results.filter((r) => r.status === 'SKIPPED').length} passed, ${failed} failed, ${results.filter((r) => r.status === 'SKIPPED').length} skipped.`,
  '',
  '| # | Step | Result | Time | Notes | Screenshot |',
  '|---|---|---|---|---|---|',
  ...results.map(
    (r) =>
      `| ${r.n} | ${r.name} | ${r.status} | ${r.seconds ?? ''}s | ${(r.note ?? '').replace(/\|/g, '/')} | ${r.shot && existsSync(path.join(reportDir, r.shot)) ? `[view](${r.shot})` : ''} |`,
  ),
];
writeFileSync(path.join(reportDir, 'report.md'), lines.join('\n') + '\n');
console.log(`\n${lines[2]}\nReport: ${path.join(reportDir, 'report.md')}`);
process.exit(failed === 0 ? 0 : 1);
