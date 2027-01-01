// Runs inside the app window. No Node.js here: only what the preload exposes.
// Text from the user or from recipes is always set with textContent, never as HTML.

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

const screens = [
  'screen-profile',
  'screen-plan',
  'screen-results',
  'screen-removal',
  'screen-track',
];
function show(id: string): void {
  for (const screen of screens) $(screen).hidden = screen !== id;
  window.scrollTo(0, 0);
}

function showErrors(listId: string, errors: string[]): void {
  const list = $<HTMLUListElement>(listId);
  list.replaceChildren(
    ...errors.map((message) => {
      const li = document.createElement('li');
      li.textContent = message;
      return li;
    }),
  );
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  options: { className?: string; text?: string } = {},
  ...children: Node[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (options.className) node.className = options.className;
  if (options.text !== undefined) node.textContent = options.text;
  node.append(...children);
  return node;
}

// ---- Step 1: profile ----

$<HTMLFormElement>('profile-form').addEventListener('input', () =>
  showErrors('profile-errors', []),
);

$<HTMLFormElement>('profile-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const data = new FormData(event.target as HTMLFormElement);
  const profile: Record<string, string> = {};
  for (const [key, value] of data.entries()) profile[key] = String(value);

  const result = await window.optOut.submitProfile(profile);
  showErrors('profile-errors', result.errors);
  if (result.plan) {
    renderPlan(result.plan);
    show('screen-plan');
  }
});

// ---- Step 2: search plan ----

function renderSite(site: PlanSite): HTMLElement {
  const card = el('div', { className: site.canSearch ? 'site' : 'site disabled' });
  card.dataset.siteId = site.id;

  const header = el('label', { className: 'site-header' });
  const siteBox = el('input');
  siteBox.type = 'checkbox';
  siteBox.className = 'site-box';
  siteBox.checked = site.canSearch;
  siteBox.disabled = !site.canSearch;
  header.append(
    siteBox,
    el('span', { className: 'site-name', text: site.name }),
    el('span', {
      className: 'tag',
      text: site.kind === 'broker' ? 'Data broker' : 'Search engine',
    }),
  );
  card.append(header);

  if (!site.canSearch) {
    card.append(el('p', { className: 'muted', text: site.reason ?? '' }));
    return card;
  }

  const details = el('ul', { className: 'details' });
  for (const detail of site.details) {
    const box = el('input');
    box.type = 'checkbox';
    box.className = 'detail-box';
    box.checked = true;
    box.dataset.key = detail.key;
    box.dataset.required = String(detail.required);
    if (detail.required) box.disabled = true;
    const line = el(
      'label',
      {},
      box,
      el('span', { text: `${detail.label}: ` }),
      el('strong', { text: detail.value }),
    );
    if (detail.required)
      line.append(el('span', { className: 'muted', text: ' (needed to search this site)' }));
    details.append(el('li', {}, line));
  }
  card.append(el('p', { className: 'muted', text: 'Sends:' }), details);

  siteBox.addEventListener('change', () => {
    details.querySelectorAll<HTMLInputElement>('.detail-box').forEach((box) => {
      if (box.dataset.required !== 'true') box.disabled = !siteBox.checked;
    });
    card.classList.toggle('off', !siteBox.checked);
  });
  return card;
}

function renderPlan(plan: PlanSite[]): void {
  showErrors('plan-errors', []);
  const searchable = plan.filter((s) => s.canSearch);
  const notSearchable = plan.filter((s) => !s.canSearch);
  const list = $('plan-list');
  list.replaceChildren(
    el('h3', { text: `Sites the app can search (${searchable.length})` }),
    ...searchable.map(renderSite),
  );
  if (notSearchable.length > 0) {
    list.append(
      el('h3', { text: `Not searched automatically (${notSearchable.length})` }),
      ...notSearchable.map(renderSite),
    );
  }
}

function readSelections(): { siteId: string; keys: string[] }[] {
  const selections: { siteId: string; keys: string[] }[] = [];
  document.querySelectorAll<HTMLElement>('#plan-list .site').forEach((card) => {
    const siteBox = card.querySelector<HTMLInputElement>('.site-box');
    if (!siteBox || !siteBox.checked || siteBox.disabled) return;
    const keys = [...card.querySelectorAll<HTMLInputElement>('.detail-box')]
      .filter((box) => box.checked)
      .map((box) => box.dataset.key ?? '');
    selections.push({ siteId: card.dataset.siteId ?? '', keys });
  });
  return selections;
}

$('plan-back').addEventListener('click', () => show('screen-profile'));

$('plan-approve').addEventListener('click', async () => {
  const selections = readSelections();
  if (selections.length === 0) {
    showErrors('plan-errors', ['Tick at least one site, or go back.']);
    return;
  }
  const result = await window.optOut.approvePlan(selections);
  showErrors('plan-errors', result.errors);
  if (result.errors.length > 0) return;

  $('site-summary').replaceChildren();
  $('engine-list').replaceChildren();
  $('listing-list').replaceChildren();
  showErrors('results-errors', []);
  $<HTMLButtonElement>('results-continue').disabled = true;
  $('search-status').textContent = 'Searching the approved sites. This can take a minute...';
  show('screen-results');
  renderResults(await window.optOut.runSearch());
});

// ---- Step 3: search results and match review ----

const OUTCOME_TEXT = {
  found: (n: number) => `${n} result${n === 1 ? '' : 's'} found`,
  none: () => 'No results',
  failed: () => "Couldn't search this site right now",
  blocked: () => 'This site showed a check (such as "Verify you are human")',
};
const LEVEL_TEXT = { likely: 'Likely you', possible: 'Possibly you', unlikely: 'Probably not you' };

function renderResults(outcome: SearchOutcome): void {
  $('search-status').textContent = 'Search finished. Nothing has been sent to any broker yet.';
  $('site-summary').replaceChildren(...outcome.sites.map(renderSiteSummary));

  if (outcome.engines.length > 0) {
    const box = el(
      'div',
      { className: 'callout' },
      el('p', {
        text: 'Search engines block automated searches, so they open in your own browser. Each click searches only people-search sites from the Opt Out Rights broker directory, 10 sites at a time, for the details you approved. If you find a page about you, copy its link and paste it in the box below.',
      }),
    );
    for (const engine of outcome.engines) {
      const button = el('button', { text: `Search 10 broker sites on ${engine.name}` });
      button.type = 'button';
      button.addEventListener('click', async () => {
        const result = await window.optOut.openEngine(engine.siteId);
        if (result && result.total > 0) {
          const next = (result.opened % result.total) + 1;
          button.textContent = `Search the next 10 on ${engine.name} (group ${next} of ${result.total})`;
        }
      });
      box.append(button);
    }
    $('engine-list').append(box);
  }
  renderAddLink();
  renderListings(outcome.listings);
}

// A box for links the user found themselves: in their own browser, or on a
// search engine. The app says what it can do with each one.
function renderAddLink(): void {
  const input = el('input');
  input.type = 'url';
  input.className = 'wide';
  input.placeholder = 'https://www.example.com/your-listing';
  input.setAttribute('aria-label', 'Link to a page about you');
  const add = el('button', { text: 'Check this link' });
  add.type = 'button';
  const answer = el('div', { className: 'answer' });
  answer.setAttribute('role', 'status');
  add.addEventListener('click', async () => {
    const result = await window.optOut.addListing(input.value);
    answer.replaceChildren();
    if (result.kind === 'invalid') {
      answer.append(
        el('p', { className: 'error', text: 'Paste a full link that starts with https://' }),
      );
    } else if (result.kind === 'recipe') {
      input.value = '';
      answer.append(
        el('p', { text: 'Added below as "That\'s me". The app can remove it for you.' }),
      );
      renderListings(result.listings);
    } else if (result.kind === 'directory') {
      const { broker } = result;
      answer.append(
        el('p', {
          text: `${broker.name} is in the broker directory, but the app can't remove listings there automatically yet.`,
        }),
      );
      if (broker.hasOptOut) {
        const open = el('button', { text: `Open ${broker.name}'s opt-out page in my browser` });
        open.type = 'button';
        open.addEventListener('click', () => void window.optOut.openDirectoryOptOut(broker.domain));
        answer.append(open);
      }
      if (broker.email) {
        answer.append(el('p', { className: 'muted', text: `Privacy email: ${broker.email}` }));
      }
    } else {
      answer.append(
        el('p', {
          text: "This site isn't in the broker directory yet. Please tell Opt Out Rights about it, so it can be added.",
        }),
      );
    }
  });
  $('add-link').replaceChildren(
    el('h3', { text: 'Found a page about you yourself?' }),
    el('p', { className: 'muted', text: 'Paste its link. Nothing is sent to the site.' }),
    el('div', { className: 'row' }, input, add),
    answer,
  );
}

// One line per site. If a site showed a check, offer to open it in a window
// where the user completes the check; the app then reads the results.
function renderSiteSummary(site: SiteSummary): HTMLElement {
  const li = el(
    'li',
    {},
    el('strong', { text: `${site.name}: ` }),
    el('span', { text: OUTCOME_TEXT[site.outcome](site.count) }),
  );
  if (site.outcome === 'blocked' || site.outcome === 'failed') {
    const button = el('button', {
      text: site.outcome === 'blocked' ? 'Open it so I can finish the check' : 'Try in a window',
    });
    button.type = 'button';
    button.addEventListener('click', async () => {
      button.disabled = true;
      button.textContent = 'Complete any check in the window that opened...';
      const result = await window.optOut.searchVisible(site.siteId);
      if (!result) {
        button.disabled = false;
        button.textContent = 'Try again';
        return;
      }
      li.replaceWith(renderSiteSummary(result.summary));
      renderListings(result.listings);
    });
    li.append(document.createTextNode(' '), button);
  }
  if (site.outcome === 'blocked') {
    const own = el('button', { text: 'Search in my own browser instead' });
    own.type = 'button';
    const hint = el('p', { className: 'muted', text: '' });
    own.addEventListener('click', async () => {
      if (await window.optOut.searchExternal(site.siteId)) {
        hint.textContent = `If the check keeps coming back in the app, use your own browser. If you find yourself on ${site.name}, copy the page's link and paste it in the box below.`;
      }
    });
    li.append(document.createTextNode(' '), own, hint);
  }
  return li;
}

function renderListings(listings: Listing[]): void {
  const list = $('listing-list');
  list.replaceChildren();
  $<HTMLButtonElement>('results-continue').disabled = listings.length === 0;
  if (listings.length === 0) {
    list.append(el('p', { text: 'No listings were found on the sites searched.' }));
    return;
  }
  list.append(
    el('h3', { text: 'Which of these are you?' }),
    el('p', {
      className: 'muted',
      text: 'The app sorted them using your name, age range and city. Only the ones you mark "That\'s me" go on to removal.',
    }),
  );
  for (const listing of listings) list.append(renderListing(listing));
}

function renderListing(listing: Listing): HTMLElement {
  const card = el('div', { className: `site listing ${listing.match.level}` });
  card.dataset.listingId = listing.id;
  const header = el(
    'div',
    { className: 'site-header' },
    el('span', { className: 'site-name', text: listing.name }),
    el('span', { className: 'tag', text: LEVEL_TEXT[listing.match.level] }),
    el('span', { className: 'tag', text: listing.siteName }),
  );
  const facts = el('ul', { className: 'details' });
  if (listing.age !== undefined) facts.append(el('li', { text: `Age: ${listing.age}` }));
  if (listing.cities.length > 0) {
    facts.append(el('li', { text: `Places: ${listing.cities.slice(0, 4).join('; ')}` }));
  }
  if (listing.relatives.length > 0) {
    facts.append(el('li', { text: `Related people: ${listing.relatives.slice(0, 4).join(', ')}` }));
  }
  if (listing.link && listing.cities.length === 0) {
    facts.append(el('li', { text: `Page: ${listing.link}` }));
  }
  for (const reason of listing.match.reasons)
    facts.append(el('li', { className: 'muted', text: reason }));

  const choice = el('div', { className: 'choice' });
  for (const [value, text] of [
    ['me', "That's me"],
    ['not', 'Not me'],
  ] as const) {
    const radio = el('input');
    radio.type = 'radio';
    radio.name = `choice-${listing.id}`;
    radio.value = value;
    radio.checked =
      value === 'me' ? listing.match.level === 'likely' : listing.match.level !== 'likely';
    choice.append(el('label', {}, radio, el('span', { text: ` ${text}` })));
  }
  card.append(header, facts, choice);
  return card;
}

$('results-continue').addEventListener('click', async () => {
  const ids = [...document.querySelectorAll<HTMLElement>('#listing-list .listing')]
    .filter((card) => card.querySelector<HTMLInputElement>('input[value="me"]')?.checked)
    .map((card) => card.dataset.listingId ?? '');
  if (ids.length === 0) {
    showErrors('results-errors', ['Mark at least one listing as "That\'s me", or finish.']);
    return;
  }
  const plans = await window.optOut.planRemoval(ids);
  $('removal-list').replaceChildren(...plans.map(renderRemoval));
  show('screen-removal');
});

// ---- Step 4: removal ----

function renderRemoval(plan: RemovalPlan): HTMLElement {
  const card = el('div', { className: 'site' });
  card.append(
    el(
      'div',
      { className: 'site-header' },
      el('span', { className: 'site-name', text: `${plan.siteName}: ${plan.listingName}` }),
      el('span', {
        className: 'tag',
        text: plan.mode === 'auto' ? 'The app fills and sends the form' : 'Guided steps',
      }),
    ),
  );
  if (plan.draftNote) card.append(el('p', { className: 'muted', text: plan.draftNote }));
  for (const error of plan.errors) card.append(el('p', { className: 'error', text: error }));

  const fields = el('ul', { className: 'details' });
  for (const field of plan.fields) {
    const line = el('label', {});
    if (field.needsApproval) {
      const box = el('input');
      box.type = 'checkbox';
      box.className = 'approve-box';
      box.dataset.key = field.key;
      line.append(box);
    } else {
      line.append(el('span', { className: 'ok', text: '✓ ' }));
    }
    line.append(el('span', { text: `${field.label}: ` }), el('strong', { text: field.shown }));
    if (field.required)
      line.append(el('span', { className: 'muted', text: ' (required by the form)' }));
    const li = el('li', {}, line);
    if (field.warning) li.append(el('div', { className: 'warning', text: `⚠ ${field.warning}` }));
    fields.append(li);
  }
  card.append(el('p', { className: 'muted', text: 'The form will receive:' }), fields);
  if (plan.fields.some((f) => f.needsApproval)) {
    card.append(
      el('p', {
        className: 'muted',
        text: 'Tick each marked detail to approve sharing it. Details the form requires must be ticked before the request can be sent.',
      }),
    );
  }
  if (plan.mode === 'guided' && plan.steps.length > 0) {
    const steps = el('ol');
    for (const step of plan.steps) steps.append(el('li', { text: step }));
    card.append(steps);
  }

  const status = el('p', { className: 'status', text: '' });
  status.setAttribute('role', 'status');
  const send = el('button', {
    className: 'primary',
    text: plan.mode === 'auto' ? 'Approve and send' : 'Open the form',
  });
  send.type = 'button';
  send.disabled = plan.errors.length > 0;
  const finished = el('button', { text: "I've finished" });
  finished.type = 'button';
  finished.hidden = true;
  const after = el('div', { className: 'after' });

  send.addEventListener('click', async () => {
    const approved = [...card.querySelectorAll<HTMLInputElement>('.approve-box')]
      .filter((box) => box.checked)
      .map((box) => box.dataset.key ?? '');
    send.disabled = true;
    status.textContent = plan.mode === 'auto' ? 'Filling in the form...' : 'Opening the form...';
    const result = await window.optOut.sendRemoval(plan.listingId, approved);
    status.textContent = result.message;
    status.className = `status ${result.state}`;
    if (result.state === 'sent' && result.request) {
      showConfirmation(after, result.request);
    } else if (result.state === 'error') {
      send.disabled = false;
    } else {
      send.disabled = false;
      send.textContent = 'Try again';
      finished.hidden = false;
    }
  });
  finished.addEventListener('click', async () => {
    const request = await window.optOut.finishRemoval(plan.listingId);
    if (!request) return;
    finished.hidden = true;
    send.disabled = true;
    status.textContent = 'Request recorded.';
    showConfirmation(after, request);
  });

  // If the form's check keeps looping in the app's window, the user can fill
  // the form in their own browser, with a Copy button for each detail.
  const own = el('button', { text: 'Use my own browser instead' });
  own.type = 'button';
  const copyPanel = el('div', { className: 'copy-panel' });
  own.addEventListener('click', async () => {
    const approved = new Set(
      [...card.querySelectorAll<HTMLInputElement>('.approve-box')]
        .filter((box) => box.checked)
        .map((box) => box.dataset.key ?? ''),
    );
    const missing = plan.fields.filter(
      (f) => f.needsApproval && f.required && !approved.has(f.key),
    );
    if (missing.length > 0) {
      status.textContent = `This form requires: ${missing.map((f) => f.label).join(', ')}. Tick to approve, or skip this broker.`;
      status.className = 'status error';
      return;
    }
    if (!(await window.optOut.openFormExternal(plan.listingId))) return;
    const list = el('ul', { className: 'details' });
    for (const field of plan.fields.filter((f) => !f.needsApproval || approved.has(f.key))) {
      const copy = el('button', { text: 'Copy' });
      copy.type = 'button';
      copy.addEventListener('click', async () => {
        if (await window.optOut.copyField(plan.listingId, field.key)) copy.textContent = 'Copied';
      });
      list.append(
        el(
          'li',
          {},
          el('span', { text: `${field.label}: ` }),
          el('strong', { text: field.shown }),
          document.createTextNode(' '),
          copy,
        ),
      );
    }
    copyPanel.replaceChildren(
      el('p', {
        text: `The form opened in your browser. Complete any check there, then copy each detail into the form. Leave other boxes empty. When ${plan.siteName} accepts the request, press I've finished.`,
      }),
      list,
    );
    finished.hidden = false;
    status.textContent = '';
  });

  card.append(el('div', { className: 'actions' }, send, own, finished), status, copyPanel, after);
  return card;
}

function showConfirmation(container: HTMLElement, request: TrackedRequest): void {
  const input = el('input');
  input.type = 'url';
  input.placeholder = 'Paste the confirmation link here';
  input.className = 'wide';
  const open = el('button', { text: 'Open link' });
  open.type = 'button';
  const message = el('p', { className: 'muted', text: '' });
  open.addEventListener('click', async () => {
    const result = await window.optOut.openConfirmation(request.id, input.value);
    message.textContent = result.message;
  });
  container.replaceChildren(
    el('p', {
      text: `If ${request.siteName} emails you a confirmation link, paste it here. The app only opens links from ${request.siteName}.`,
    }),
    el('div', { className: 'row' }, input, open),
    message,
  );
}

$('removal-done').addEventListener('click', () => void showTracker());

// ---- Step 5: tracking and wipe ----

const STATUS_TEXT: Record<TrackStatus, string> = {
  sent: 'Request sent',
  confirmed: 'Confirmation link opened',
  removed: 'Removed',
  'still-listed': 'Still listed',
  'check-failed': "Couldn't check",
};

const day = (iso: string): string => new Date(iso).toLocaleDateString();

function renderRequests(requests: TrackedRequest[]): void {
  $('track-list').replaceChildren(
    ...requests.map((r) =>
      el(
        'li',
        { className: `request ${r.status}` },
        el('strong', { text: `${r.siteName}: ` }),
        el('span', { text: STATUS_TEXT[r.status] }),
        el('span', {
          className: 'muted',
          text: ` · sent ${day(r.sentAt)}${r.lastChecked ? ` · checked ${day(r.lastChecked)}` : ''}`,
        }),
      ),
    ),
  );
}

async function showTracker(): Promise<void> {
  const tracker = await window.optOut.getTracker();
  $('track-optin').hidden = tracker.on;
  $<HTMLButtonElement>('track-on').disabled = !tracker.available;
  $('track-status').textContent = tracker.on
    ? 'Tracking is on. Requests are saved, encrypted, on this computer.'
    : tracker.available
      ? 'Tracking is off. Nothing will be saved after you finish.'
      : "Tracking can't be turned on: this computer has no secure storage for the key.";
  renderRequests(tracker.requests);
  show('screen-track');
}

$('track-on').addEventListener('click', async () => {
  const { ok } = await window.optOut.turnOnTracker();
  if (!ok) $('track-status').textContent = "Tracking couldn't be turned on.";
  await showTracker();
});

$('track-recheck').addEventListener('click', async () => {
  $('track-status').textContent = 'Checking each listing...';
  renderRequests(await window.optOut.recheck());
  $('track-status').textContent = 'Check finished.';
});

$('track-delete').addEventListener('click', async () => {
  await window.optOut.deleteTracker();
  await showTracker();
});

$('open-tracker').addEventListener('click', () => void showTracker());

$('start-over').addEventListener('click', async () => {
  await window.optOut.clearSession();
  $<HTMLFormElement>('profile-form').reset();
  for (const id of ['plan-list', 'site-summary', 'engine-list', 'listing-list', 'removal-list']) {
    $(id).replaceChildren();
  }
  show('screen-profile');
  await showTrackerNote();
});

async function showTrackerNote(autoCheck = false): Promise<void> {
  const tracker = await window.optOut.getTracker();
  $('tracker-note').hidden = !tracker.on || tracker.requests.length === 0;
  if (!tracker.on || tracker.requests.length === 0) return;
  if (autoCheck && tracker.due > 0) {
    // Re-check due requests by itself when the app opens, so the user doesn't have to.
    $('tracker-note-text').textContent = ` Re-checking ${tracker.due} saved request(s)...`;
    const requests = await window.optOut.recheck();
    const removed = requests.filter((r) => r.status === 'removed').length;
    $('tracker-note-text').textContent =
      ` Checked just now: ${removed} of ${requests.length} removed.`;
    return;
  }
  $('tracker-note-text').textContent =
    tracker.due > 0 ? ` ${tracker.due} request(s) are ready to re-check.` : '';
}
void showTrackerNote(true);

const versionEl = document.getElementById('version');
if (versionEl) {
  const { electron, chrome } = window.optOut.versions;
  versionEl.textContent = `Electron ${electron} · Chromium ${chrome}`;
}
