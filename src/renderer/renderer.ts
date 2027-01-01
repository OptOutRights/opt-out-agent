// Runs inside the app window. No Node.js here: only what the preload exposes.
// Text from the user or from recipes is always set with textContent, never as HTML.

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

const screens = ['screen-profile', 'screen-plan', 'screen-approved'];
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

  $('approved-list').replaceChildren(
    ...result.approved.map((search) =>
      el(
        'li',
        {},
        el('strong', { text: search.name }),
        el('span', { text: `: ${Object.values(search.sends).join(', ')}` }),
      ),
    ),
  );
  show('screen-approved');
});

// ---- Step 3: approved ----

$('start-over').addEventListener('click', async () => {
  await window.optOut.clearSession();
  $<HTMLFormElement>('profile-form').reset();
  $('plan-list').replaceChildren();
  $('approved-list').replaceChildren();
  show('screen-profile');
});

const versionEl = document.getElementById('version');
if (versionEl) {
  const { electron, chrome } = window.optOut.versions;
  versionEl.textContent = `Electron ${electron} · Chromium ${chrome}`;
}
