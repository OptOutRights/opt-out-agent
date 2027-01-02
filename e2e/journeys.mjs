// Human-style journeys: short trips through the app that try the buttons,
// boxes and combinations the main human test (e2e/human.mjs) doesn't.
// Each journey starts a fresh app, acts like a person (finds things by the
// words on screen), checks what a person would see, and takes a screenshot.
// One failing journey doesn't stop the others.
//
// Only pretend brokers on this computer are used. Links the app would open in
// your own browser are recorded instead of opened.
//
// Run with:     npm run test:journeys
// Watch slower: HUMAN_PAUSE=1000 npm run test:journeys
// Report:       e2e-report/journeys.md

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
import { checkRecipe, startFakeBroker, testRecipe } from './fake-broker.mjs';

const root = path.resolve(import.meta.dirname, '..');
const pause = Number(process.env.HUMAN_PAUSE ?? 200);
const reportDir = path.join(root, 'e2e-report', 'journeys');
rmSync(reportDir, { recursive: true, force: true });
mkdirSync(reportDir, { recursive: true });

const broker = await startFakeBroker();
const work = mkdtempSync(path.join(tmpdir(), 'opt-out-agent-journeys-'));
const P = broker.port;

// ---- Recipe variants for the pretend broker ----

const removalBlock = /removal:\n[\s\S]*$/;
const recipes = {
  normal: () => testRecipe(P),
  check: () => checkRecipe(P),
  guided: () =>
    testRecipe(P).replace(
      removalBlock,
      `removal:
  method: manual
  entry_url: http://127.0.0.1:${P}/optout
  manual_steps: ["Open the form.", "Type your first and last name.", "Press Next."]
`,
    ),
  optionalCity: () =>
    testRecipe(P)
      .replace(
        `entry_url: http://127.0.0.1:${P}/optout`,
        `entry_url: http://127.0.0.1:${P}/optout2`,
      )
      .replace(
        '    - { selector: "#state"',
        '    - { selector: "#city", value: city, type: text, required: false, disclosure: extra }\n    - { selector: "#state"',
      ),
  brokenForm: () =>
    testRecipe(P).replace(
      `entry_url: http://127.0.0.1:${P}/optout`,
      `entry_url: http://127.0.0.1:${P}/broken-form`,
    ),
};

// ---- Journey runner ----

const results = [];
async function journey(name, setup, run) {
  const n = String(results.length + 1).padStart(2, '0');
  const dir = mkdtempSync(path.join(work, `j${n}-`));
  const recipeDir = path.join(dir, 'recipes');
  mkdirSync(path.join(recipeDir, 'brokers'), { recursive: true });
  cpSync(path.join(root, 'recipes', 'schema'), path.join(recipeDir, 'schema'), { recursive: true });
  cpSync(path.join(root, 'recipes', 'directory.json'), path.join(recipeDir, 'directory.json'));
  for (const [file, make] of Object.entries(setup.recipes ?? { testbroker: recipes.normal })) {
    writeFileSync(path.join(recipeDir, 'brokers', `${file}.yaml`), make());
  }
  const userData = setup.userData ?? path.join(dir, 'user-data');
  broker.state.removed = false;
  broker.state.forms.length = 0;
  broker.state.listingCode = 200;

  const launch = async (extraEnv = {}) => {
    const app = await electron.launch({
      args: [root],
      cwd: root,
      env: {
        ...process.env,
        OPT_OUT_AGENT_RECIPES: recipeDir,
        OPT_OUT_AGENT_USER_DATA: userData,
        ...extraEnv,
      },
    });
    await app.evaluate(({ shell }) => {
      globalThis.opened = [];
      shell.openExternal = async (url) => {
        globalThis.opened.push(url);
      };
    });
    const win = await app.firstWindow();
    await win.setViewportSize({ width: 1100, height: 900 }).catch(() => {});
    return { app, win, h: helpers(app, win) };
  };

  const started = Date.now();
  let status = 'PASS';
  let note;
  let current;
  try {
    current = await launch(setup.env);
    note =
      (await run({ ...current, relaunch: launch, userData, setCurrent: (c) => (current = c) })) ??
      '';
  } catch (error) {
    status = 'FAIL';
    note = String(error.message ?? error).split('\n')[0];
  }
  const shot = `${n}-${name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 50)}.png`;
  await current?.win
    .screenshot({ path: path.join(reportDir, shot), fullPage: true })
    .catch(() => {});
  await current?.win.waitForTimeout(pause).catch(() => {});
  await current?.app.close().catch(() => {});
  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  results.push({ n, name, status, note, shot, seconds });
  console.log(`${status} ${n} ${name}${note ? ` (${note})` : ''}`);
}

function helpers(app, win) {
  const visibleText = (text) => win.getByText(text).filter({ visible: true }).first();
  const h = {
    see: (text, timeout = 15_000) => visibleText(text).waitFor({ timeout }),
    notSee: async (text) => {
      if (
        await visibleText(text)
          .isVisible()
          .catch(() => false)
      ) {
        throw new Error(`"${text}" should not be shown`);
      }
    },
    button: (name) => win.getByRole('button', { name }).filter({ visible: true }).first(),
    type: async (label, text) => {
      const box = win.getByLabel(label, { exact: false }).first();
      await box.click();
      await box.fill('');
      if (text) await box.pressSequentially(text, { delay: 15 });
    },
    opened: () => app.evaluate(() => globalThis.opened),
    lastOpened: async () => (await app.evaluate(() => globalThis.opened)).at(-1) ?? '',
    ensure: (ok, message) => {
      if (!ok) throw new Error(message);
    },
    // Fill the first screen. Pass null to leave an optional box empty.
    details: async ({
      first = 'Ada',
      last = 'Lee',
      email = 'mask@relay.example',
      city = 'Oakland',
      state = 'CA',
      age = '30-39',
    } = {}) => {
      await h.type('First name', first);
      await h.type('Last name', last);
      await h.type('Email', email);
      if (city !== null) await h.type('City', city);
      if (state !== null)
        await win.getByLabel('State', { exact: false }).first().selectOption(state);
      if (age !== null) await win.getByLabel('Age', { exact: false }).first().selectOption(age);
    },
    toPlan: async (options) => {
      await h.details(options);
      await h.button('Continue to search plan').click();
      await h.see('Sites the app can search');
    },
    untick: (site) => win.getByRole('checkbox', { name: new RegExp(`^${site}`) }).uncheck(),
    // Search only the brokers (engines unticked), then wait for the results.
    toResults: async (options, { keepEngines = false } = {}) => {
      await h.toPlan(options);
      if (!keepEngines) {
        await h.untick('Google');
        await h.untick('Bing');
      }
      await h.button('Approve and search').click();
      await h.see('Search finished', 60_000);
    },
    toRemoval: async (options) => {
      await h.toResults(options);
      await h.button('Continue to removal').click();
      await h.see('The form will receive:');
    },
    sendApproved: async () => {
      await win.getByRole('checkbox', { name: /Email/ }).check();
      await h.button('Approve and send').click();
      await h.see('accepted the request', 60_000);
    },
  };
  return h;
}

// ---- The journeys ----

try {
  // Your details
  await journey('Empty first name is refused', {}, async ({ win, h }) => {
    await h.details({ first: '' });
    await h.button('Continue to search plan').click();
    await win.waitForTimeout(300);
    await h.see('Your details');
    await h.notSee('Sites the app can search');
    const message = await win
      .getByRole('textbox', { name: 'First name' })
      .evaluate((i) => i.validationMessage);
    h.ensure(message.length > 0, 'no message about the empty first name');
    return `the form says: "${message}"`;
  });

  await journey('Wrong email format is refused', {}, async ({ win, h }) => {
    await h.details({ email: 'not-an-email' });
    await h.button('Continue to search plan').click();
    await win.waitForTimeout(300);
    await h.notSee('Sites the app can search');
    const message = await win
      .getByRole('textbox', { name: /Email/ })
      .evaluate((i) => i.validationMessage);
    h.ensure(message.length > 0, 'no message about the email');
    return `the form says: "${message}"`;
  });

  await journey('Optional details left empty', {}, async ({ win, h }) => {
    await h.toPlan({ city: null, state: null, age: null });
    const google = await win.locator('.site', { hasText: 'Google' }).textContent();
    h.ensure(
      !google.includes('City:') && !google.includes('State:'),
      'Google would get details I left empty',
    );
    const testCard = await win.locator('.site', { hasText: 'Test Broker' }).textContent();
    h.ensure(
      testCard.includes('needs') || testCard.includes('state'),
      `Test Broker card: ${testCard}`,
    );
    return "Google only gets the name; Test Broker (needs a state) explains why it can't search";
  });

  await journey('"See saved requests" is hidden when nothing is saved', {}, async ({ h }) => {
    await h.see('Your details');
    await h.notSee('See saved requests');
    return 'the start screen only offers it when requests are saved';
  });

  // Search plan
  await journey('Back from the plan keeps my details', {}, async ({ win, h }) => {
    await h.toPlan();
    await h.button('Back').click();
    await h.see('Your details');
    const first = await win.getByRole('textbox', { name: 'First name' }).inputValue();
    h.ensure(first === 'Ada', `first name is "${first}"`);
  });

  await journey('Unticked optional detail is not sent', {}, async ({ win, h }) => {
    await h.toPlan();
    await win
      .locator('.site', { hasText: 'Google' })
      .getByRole('checkbox', { name: /City/ })
      .uncheck();
    await h.untick('Bing');
    await h.button('Approve and search').click();
    await h.see('Search finished', 60_000);
    await h.button(/Search 10 broker sites on Google/).click();
    await win.waitForTimeout(200);
    const url = decodeURIComponent(await h.lastOpened());
    h.ensure(url.includes('"Ada Lee"') && !url.includes('Oakland'), `query: ${url}`);
    return 'Google query has the name but not the city';
  });

  await journey('Unticking every site is refused', {}, async ({ h }) => {
    await h.toPlan();
    for (const site of ['Test Broker', 'Google', 'Bing']) await h.untick(site);
    await h.button('Approve and search').click();
    await h.see('Tick at least one site');
  });

  // Results
  await journey('No results found', {}, async ({ h }) => {
    await h.toResults({ first: 'Zed', last: 'Nobody' });
    await h.see('No results');
    await h.see('No listings were found');
    h.ensure(await h.button('Continue to removal').isDisabled(), 'Continue is not disabled');
  });

  await journey('Every listing marked "Not me"', {}, async ({ win, h }) => {
    await h.toResults();
    const cards = win.locator('.listing');
    for (let i = 0; i < (await cards.count()); i++) {
      await cards.nth(i).getByRole('radio', { name: 'Not me' }).check();
    }
    await h.button('Continue to removal').click();
    await h.see('Mark at least one listing');
  });

  await journey(
    'Pasted links: broken, unknown, directory without opt-out page',
    {},
    async ({ h, win }) => {
      await h.toResults();
      const paste = async (link) => {
        await win.getByLabel('Link to a page about you').fill(link);
        await h.button('Check this link').click();
        await win.waitForTimeout(150);
      };
      await paste('hello');
      await h.see('Paste a full link that starts with https://');
      await paste('https://example.org/ada');
      await h.see("isn't in the broker directory");
      const directory = JSON.parse(
        readFileSync(path.join(root, 'recipes', 'directory.json'), 'utf8'),
      );
      const noOptOut = directory.brokers.find((b) => !b.optOutUrl);
      await paste(`https://${noOptOut.domain}/ada-lee`);
      await h.see(`${noOptOut.name} is in the broker directory`);
      h.ensure(
        !(await win
          .locator('#add-link .answer button')
          .isVisible()
          .catch(() => false)),
        'an opt-out button is shown for a broker with no opt-out page',
      );
      return `checked with ${noOptOut.name}`;
    },
  );

  await journey('Google groups go round and come back to group 1', {}, async ({ h, win }) => {
    await h.toResults(undefined, { keepEngines: true });
    const google = h.button(/on Google/);
    await google.click();
    const label = await google.textContent();
    const total = Number(label.match(/of (\d+)/)[1]);
    for (let i = 1; i < total; i++) await google.click();
    await win.waitForTimeout(150);
    const after = await google.textContent();
    h.ensure(after.includes(`group 1 of ${total}`), `after ${total} clicks: ${after}`);
    const urls = await h.opened();
    h.ensure(
      new Set(urls).size === total,
      `${new Set(urls).size} different searches for ${total} groups`,
    );
    return `${total} different groups, then back to group 1`;
  });

  await journey(
    '"Open it so I can finish the check", then close the window',
    { recipes: { checkbroker: recipes.check } },
    async ({ app, h }) => {
      await h.toResults({ first: 'Ada', last: 'Lee' });
      await h.see('This site showed a check');
      const windowOpened = app.waitForEvent('window');
      await h.button('Open it so I can finish the check').click();
      const checkWindow = await windowOpened;
      await checkWindow.waitForLoadState();
      const title = await checkWindow.title();
      await checkWindow.close();
      await h.see("Couldn't search this site right now", 20_000);
      await h.see('Try in a window');
      return `the check window ("${title}") opened; after closing it, the app offers to try again`;
    },
  );

  // Removal
  await journey('Own browser path asks for approval first', {}, async ({ h }) => {
    await h.toRemoval();
    await h.button('Use my own browser instead').click();
    await h.see('This form requires');
    h.ensure((await h.opened()).length === 0, 'the form opened before approval');
    return 'nothing opened until the email is approved';
  });

  await journey('Own browser path with approval, then "I\'ve finished"', {}, async ({ win, h }) => {
    await h.toRemoval();
    await win.getByRole('checkbox', { name: /Email/ }).check();
    await h.button('Use my own browser instead').click();
    await h.see('The form opened in your browser');
    h.ensure(broker.state.forms.length === 0, 'the app sent the form itself');
    await h.button("I've finished").click();
    await h.see('Request recorded.');
    await h.see('paste it here');
    return 'request recorded, confirmation box shown, nothing sent by the app';
  });

  await journey(
    'Guided (manual) recipe',
    { recipes: { testbroker: recipes.guided } },
    async ({ h }) => {
      await h.toRemoval();
      await h.see('Guided steps');
      await h.see('Type your first and last name.');
      await h.button('Open the form').click();
      await h.see('Follow the steps below');
      h.ensure(broker.state.forms.length === 0, 'the app sent a form in guided mode');
    },
  );

  await journey(
    'Optional detail left unapproved is not sent',
    { recipes: { testbroker: recipes.optionalCity } },
    async ({ win, h }) => {
      await h.toRemoval();
      await h.see('City:');
      h.ensure(
        !(await win.getByRole('checkbox', { name: /City/ }).isChecked()),
        'City is approved without me ticking it',
      );
      await h.sendApproved();
      const sent = broker.state.forms[0] ?? {};
      h.ensure(!sent.c, `the city was sent: ${JSON.stringify(sent)}`);
      return `broker received ${JSON.stringify(sent)}`;
    },
  );

  await journey(
    "The form page doesn't load",
    { recipes: { testbroker: recipes.brokenForm } },
    async ({ win, h }) => {
      await h.toRemoval();
      await win.getByRole('checkbox', { name: /Email/ }).check();
      await h.button('Approve and send').click();
      await h.see("The form didn't load", 30_000);
      await h.see('Try again');
    },
  );

  // Tracking
  await journey('Re-check: still listed', {}, async ({ h }) => {
    await h.toRemoval();
    await h.sendApproved();
    await h.button('Done: tracking and wipe').click();
    await h.button('Check now').click();
    await h.see('Still listed', 60_000);
  });

  await journey("Re-check: the site can't be checked", {}, async ({ h }) => {
    await h.toRemoval();
    await h.sendApproved();
    broker.state.listingCode = 500;
    await h.button('Done: tracking and wipe').click();
    await h.button('Check now').click();
    await h.see("Couldn't check", 60_000);
  });

  await journey('Tracking on a computer without secure storage', {}, async ({ app, h }) => {
    await app.evaluate(({ safeStorage }) => {
      safeStorage.isEncryptionAvailable = () => false;
    });
    await h.toRemoval();
    await h.sendApproved();
    await h.button('Done: tracking and wipe').click();
    await h.see("Tracking can't be turned on");
    h.ensure(await h.button('Turn on tracking').isDisabled(), 'Turn on tracking is not disabled');
  });

  await journey(
    'Saved requests are re-checked by themselves when the app opens',
    { env: { OPT_OUT_AGENT_RECHECK_DAYS: '0' } },
    async ({ win, h, relaunch, app, setCurrent }) => {
      await h.toRemoval();
      await h.sendApproved();
      await win
        .getByPlaceholder('Paste the confirmation link here')
        .fill(`http://127.0.0.1:${P}/confirm?t=1`);
      await h.button('Open link').click();
      await h.see('opened');
      await h.button('Done: tracking and wipe').click();
      await h.button('Turn on tracking').click();
      await h.see('Tracking is on');
      await app.close();
      const next = await relaunch({ OPT_OUT_AGENT_RECHECK_DAYS: '0' });
      setCurrent(next);
      await next.h.see('Checked just now: 1 of 1 removed', 30_000);
      return 'reopened app re-checked the saved request by itself';
    },
  );

  // Whole app
  await journey(
    'Quitting in the middle leaves nothing behind',
    {},
    async ({ app, h, relaunch, userData, setCurrent }) => {
      await h.toResults();
      await app.close();
      h.ensure(
        !existsSync(path.join(userData, 'tracked-requests.enc')),
        'a tracking file was saved',
      );
      const next = await relaunch();
      setCurrent(next);
      await next.h.see('Your details');
      const first = await next.win.getByRole('textbox', { name: 'First name' }).inputValue();
      next.h.ensure(first === '', `first name shows "${first}" after reopening`);
      await next.h.notSee('See saved requests');
      return 'reopened empty, nothing saved';
    },
  );
} finally {
  broker.close();
  rmSync(work, { recursive: true, force: true });
}

// ---- Report ----

const failed = results.filter((r) => r.status === 'FAIL');
const lines = [
  '# Human-style journeys report',
  '',
  `${results.length - failed.length} passed, ${failed.length} failed.`,
  '',
  '| # | Journey | Result | Time | Notes | Screenshot |',
  '|---|---|---|---|---|---|',
  ...results.map(
    (r) =>
      `| ${r.n} | ${r.name} | ${r.status} | ${r.seconds}s | ${(r.note ?? '').replace(/\|/g, '/')} | ${existsSync(path.join(reportDir, r.shot)) ? `[view](journeys/${r.shot})` : ''} |`,
  ),
];
writeFileSync(path.join(root, 'e2e-report', 'journeys.md'), lines.join('\n') + '\n');
console.log(`\n${lines[2]}\nReport: ${path.join(root, 'e2e-report', 'journeys.md')}`);
process.exit(failed.length === 0 ? 0 : 1);
