// The only messages the app window can send to the main process.
// Every input is checked here, because the window is treated as untrusted.

import { BrowserWindow, clipboard, ipcMain, shell } from 'electron';
import { randomUUID } from 'node:crypto';
import { parseProfile, type ProfileKey } from '../profile/profile';
import { SEARCH_ENGINES } from '../plan/engines';
import { approveSearchPlan, buildSearchPlan, type SiteSelection } from '../plan/plan';
import { byLevel, matchResult } from '../match/match';
import { applyApprovals, buildRemovalPlan, type RemovalPlan } from '../removal/removal-plan';
import { clickScript, fillScript, textOnPageScript, type FillReport } from '../removal/fill';
import { isRecipeUrl, type Recipe } from '../recipes/types';
import { buildSearchUrl, engineSearchUrl } from '../search/url';
import {
  extractionScript,
  findAge,
  saysNotFound,
  stripAge,
  type FoundListing,
  type RawResult,
} from '../search/results';
import { isDue, judgeRecheck, type TrackedRequest, type TrackStatus } from '../tracker/tracker';
import { findBroker, hostOf, searchGroups, type DirectoryBroker } from '../directory/directory';
import { BrokerBrowser } from './broker-browser';
import { sessionStore } from './session-store';
import { trackerStore } from './tracker-store';

const isString = (v: unknown, max = 2000): v is string => typeof v === 'string' && v.length <= max;

function parseSelections(input: unknown): SiteSelection[] | undefined {
  if (!Array.isArray(input) || input.length > 1000) return undefined;
  const selections: SiteSelection[] = [];
  for (const item of input) {
    if (typeof item !== 'object' || item === null) return undefined;
    const { siteId, keys } = item as { siteId?: unknown; keys?: unknown };
    if (!isString(siteId) || !Array.isArray(keys) || !keys.every((k) => isString(k, 50))) {
      return undefined;
    }
    selections.push({ siteId, keys: keys as ProfileKey[] });
  }
  return selections;
}

export interface SiteSearchSummary {
  siteId: string;
  name: string;
  /** blocked: the site showed a check (such as "Verify you are human") the user can complete. */
  outcome: 'found' | 'none' | 'failed' | 'blocked';
  count: number;
}

export function registerIpc(
  recipes: Recipe[],
  directory: DirectoryBroker[],
  mainWindow: () => BrowserWindow | undefined,
  options: { recheckDays?: number } = {},
): BrokerBrowser {
  const browser = new BrokerBrowser();
  const recipeById = (id: string): Recipe | undefined => recipes.find((r) => r.id === id);

  // Requests from earlier sessions, if the user turned tracking on.
  const allRequests = (): TrackedRequest[] => sessionStore.get().requests ?? [];
  if (trackerStore.isOn()) sessionStore.update({ requests: trackerStore.load() });
  const persist = (): void => {
    if (trackerStore.isOn()) trackerStore.save(allRequests());
  };
  const setRequest = (request: TrackedRequest): void => {
    const others = allRequests().filter((r) => r.id !== request.id);
    sessionStore.update({ requests: [...others, request] });
    persist();
  };

  ipcMain.handle('profile:submit', (_event, input: unknown) => {
    const { profile, errors } = parseProfile(input);
    if (!profile) return { errors };
    const plan = buildSearchPlan(recipes, SEARCH_ENGINES, profile);
    sessionStore.update({
      profile,
      plan,
      approved: undefined,
      listings: undefined,
      removalPlans: undefined,
    });
    return { errors: [], plan };
  });

  ipcMain.handle('plan:approve', (_event, input: unknown) => {
    const { plan } = sessionStore.get();
    const selections = parseSelections(input);
    if (!plan) return { approved: [], errors: ['Enter your details first.'] };
    if (!selections) return { approved: [], errors: ['Something went wrong. Please try again.'] };
    const result = approveSearchPlan(plan, selections);
    if (result.errors.length === 0) sessionStore.update({ approved: result.approved });
    return result;
  });

  type Scored = FoundListing & { match: ReturnType<typeof matchResult> };
  type PageData = { text: string; title: string; results: RawResult[] };

  const pageScript = (recipe: Recipe): string =>
    `({ text: document.body ? document.body.innerText.slice(0, 5000) : '', title: document.title, results: ${extractionScript(recipe.search.result_fields!)} })`;

  const searchTarget = (siteId: string): { recipe: Recipe; url: string } | undefined => {
    const search = sessionStore
      .get()
      .approved?.find((s) => s.siteId === siteId && s.kind === 'broker');
    const recipe = search ? recipeById(search.siteId) : undefined;
    if (!search || !recipe?.search.url || !recipe.search.result_fields) return undefined;
    const url = buildSearchUrl(recipe.search.url, search.sends);
    return url ? { recipe, url } : undefined;
  };

  // A check page such as Cloudflare's "Just a moment..." or "Verify you are human".
  const looksLikeCheck = (status: number, data?: PageData): boolean =>
    status === 403 ||
    status === 429 ||
    status === 503 ||
    /just a moment|verify you are human|attention required/i.test(data?.title ?? '');

  const summarise = (
    recipe: Recipe,
    status: number,
    data: PageData | undefined,
  ): { summary: SiteSearchSummary; found: Scored[] } => {
    const base = { siteId: recipe.id, name: recipe.name };
    const none = (outcome: SiteSearchSummary['outcome']) => ({
      summary: { ...base, outcome, count: 0 },
      found: [],
    });
    if (status === 404 || (data && saysNotFound(data.text, recipe.search.not_found_text))) {
      return none('none');
    }
    if (looksLikeCheck(status, data)) return none('blocked');
    if (status === 0 || status >= 400 || !data) return none('failed');
    const profile = sessionStore.get().profile!;
    const found: Scored[] = data.results.map((raw, i) => ({
      ...raw,
      id: `${recipe.id}-${i}`,
      siteId: recipe.id,
      siteName: recipe.name,
      age: findAge([raw.name, ...raw.ages]),
      match: matchResult(profile, raw),
    }));
    const outcome = found.length > 0 ? 'found' : 'none';
    return { summary: { ...base, outcome, count: found.length }, found };
  };

  // Replaces one site's results and keeps the list sorted, most likely first.
  const storeListings = (siteId: string, found: Scored[]): Scored[] => {
    const others = (sessionStore.get().listings ?? []).filter((l) => l.siteId !== siteId);
    const listings = [...others, ...found].sort((a, b) => byLevel(a.match.level, b.match.level));
    sessionStore.update({ listings });
    return listings;
  };
  const forWindow = (listings: Scored[]) =>
    listings.map((l) => ({ ...l, name: stripAge(l.name) || l.name }));

  // Runs the approved broker searches, one at a time, in hidden windows.
  ipcMain.handle('search:run', async () => {
    const { approved, profile } = sessionStore.get();
    if (!approved || !profile) return { sites: [], listings: [], engines: [] };

    const sites: SiteSearchSummary[] = [];
    sessionStore.update({ listings: [] });
    for (const search of approved.filter((s) => s.kind === 'broker')) {
      const target = searchTarget(search.siteId);
      if (!target) {
        sites.push({ siteId: search.siteId, name: search.name, outcome: 'failed', count: 0 });
        continue;
      }
      const { recipe, url } = target;
      const page = await browser.read<PageData>(url, pageScript(recipe), (u) =>
        isRecipeUrl(recipe, u),
      );
      const { summary, found } = summarise(recipe, page.status, page.data);
      sites.push(summary);
      storeListings(recipe.id, found);
    }

    const engines = approved
      .filter((s) => s.kind === 'search-engine')
      .map((s) => ({ siteId: s.siteId, name: s.name }));
    return { sites, engines, listings: forWindow(sessionStore.get().listings ?? []) };
  });

  // When a site showed a check, open the same search in a visible window. The
  // user completes the check themselves; the app then reads the results.
  ipcMain.handle('search:visible', async (_event, siteId: unknown) => {
    const target = isString(siteId, 200) ? searchTarget(siteId) : undefined;
    if (!target || !sessionStore.get().profile) return undefined;
    const { recipe, url } = target;
    const { win } = await browser.open(url, (u) => isRecipeUrl(recipe, u), mainWindow());
    const stillChecking = `/just a moment|verify you are human|attention required/i.test(document.title)`;
    const end = Date.now() + 3 * 60_000;
    let ready = false;
    while (!ready && Date.now() < end && !win.isDestroyed()) {
      ready =
        (await browser.run<boolean>(
          win,
          `document.readyState === 'complete' && !(${stillChecking})`,
        )) === true;
      if (!ready) await new Promise((r) => setTimeout(r, 1000));
    }
    const data = ready ? await browser.run<PageData>(win, pageScript(recipe)) : undefined;
    if (!win.isDestroyed()) win.close();
    const { summary, found } = summarise(recipe, data ? 200 : 0, data);
    return { summary, listings: forWindow(storeListings(recipe.id, found)) };
  });

  // When a site's check keeps looping in the app's window, search it in the
  // user's own browser instead. The user can paste back any listing they find.
  ipcMain.handle('search:external', async (_event, siteId: unknown) => {
    const target = isString(siteId, 200) ? searchTarget(siteId) : undefined;
    if (!target) return false;
    await shell.openExternal(target.url);
    return true;
  });

  // Search engines block automated browsers, so they open in the user's own
  // browser, with only the details approved in the search plan. Each click
  // searches the next group of people-search sites from the broker directory.
  const ownDomains = recipes.map((r) => hostOf(r.website)).filter((d): d is string => !!d);
  ipcMain.handle('engine:open', async (_event, siteId: unknown) => {
    const search = sessionStore
      .get()
      .approved?.find((s) => s.siteId === siteId && s.kind === 'search-engine');
    if (!search) return undefined;
    const groups = searchGroups(directory, ownDomains, search.sends.state);
    const rounds = sessionStore.get().engineRounds ?? {};
    const round = rounds[search.siteId] ?? 0;
    const group = groups.length > 0 ? groups[round % groups.length] : [];
    const url = engineSearchUrl(search.siteId, search.sends, group);
    if (!url) return undefined;
    await shell.openExternal(url);
    sessionStore.update({ engineRounds: { ...rounds, [search.siteId]: round + 1 } });
    return { opened: (round % Math.max(groups.length, 1)) + 1, total: groups.length };
  });

  // The user pasted a link they found. If the app has a recipe for that site,
  // it becomes a listing for removal. Otherwise, look it up in the directory.
  ipcMain.handle('listing:add', (_event, link: unknown) => {
    const { profile, listings } = sessionStore.get();
    if (!profile || !isString(link, 2000) || !hostOf(link)) return { kind: 'invalid' };
    const recipe = recipes.find((r) => isRecipeUrl(r, link.trim()));
    if (recipe) {
      const url = new URL(link.trim()).href;
      if ((listings ?? []).some((l) => l.link === url)) {
        return { kind: 'recipe', listings: forWindow(listings ?? []) };
      }
      const added = {
        id: `${recipe.id}-added-${randomUUID()}`,
        siteId: recipe.id,
        siteName: recipe.name,
        name: `${profile.first_name} ${profile.last_name}`,
        ages: [],
        cities: [],
        relatives: [],
        link: url,
        match: { level: 'likely' as const, reasons: ['You added this link.'] },
      };
      const all = [added, ...(listings ?? [])];
      sessionStore.update({ listings: all });
      return { kind: 'recipe', listings: forWindow(all) };
    }
    const broker = findBroker(directory, link);
    if (broker) {
      return {
        kind: 'directory',
        broker: {
          name: broker.name,
          domain: broker.domain,
          hasOptOut: !!broker.optOutUrl,
          email: broker.email,
        },
      };
    }
    return { kind: 'unknown' };
  });

  // Opens a directory broker's opt-out page in the user's own browser.
  ipcMain.handle('directory:open', async (_event, domain: unknown) => {
    const broker = directory.find((b) => b.domain === domain);
    if (!broker?.optOutUrl) return false;
    await shell.openExternal(broker.optOutUrl);
    return true;
  });

  // The user picked which listings are theirs. Build a removal plan for each.
  ipcMain.handle('removal:plan', (_event, ids: unknown) => {
    const { listings, profile } = sessionStore.get();
    if (!profile || !listings || !Array.isArray(ids) || !ids.every((id) => isString(id, 200)))
      return [];
    const plans: Record<string, RemovalPlan> = {};
    for (const listing of listings.filter((l) => ids.includes(l.id))) {
      const recipe = recipeById(listing.siteId);
      if (recipe) plans[listing.id] = buildRemovalPlan(recipe, profile, listing);
    }
    sessionStore.update({ removalPlans: plans });
    return Object.values(plans);
  });

  // After the user approves, open the form in a visible window, fill it and send it.
  ipcMain.handle('removal:send', async (_event, listingId: unknown, approvedKeys: unknown) => {
    const plan = isString(listingId, 200)
      ? sessionStore.get().removalPlans?.[listingId]
      : undefined;
    const recipe = plan ? recipeById(plan.siteId) : undefined;
    if (!plan || !recipe)
      return { state: 'error', message: 'Something went wrong. Please try again.' };
    if (plan.errors.length > 0) return { state: 'error', message: plan.errors.join(' ') };
    const keys = Array.isArray(approvedKeys) ? approvedKeys.filter((k) => isString(k, 50)) : [];
    const { fields, missing } = applyApprovals(plan, keys as string[]);
    if (missing.length > 0) {
      return {
        state: 'error',
        message: `This form requires: ${missing.join(', ')}. Tick to approve, or skip this broker.`,
      };
    }

    const allowed = (u: string): boolean => isRecipeUrl(recipe, u);
    const { win, status } = await browser.open(plan.formUrl, allowed, mainWindow());
    if (status === 0 || status >= 400) {
      return {
        state: 'needs-you',
        message: "The form didn't load. Check the window, or try again later.",
      };
    }
    if (plan.mode === 'guided') {
      return { state: 'needs-you', message: 'Follow the steps below in the window that opened.' };
    }

    const first = fields[0];
    if (first && !(await browser.waitFor(win, first.selector))) {
      return {
        state: 'needs-you',
        message:
          "The form didn't appear. If the window shows a check such as 'Verify you are human', complete it, then press Try again.",
      };
    }
    for (const step of recipe.removal.before_form ?? [])
      await browser.run(win, clickScript(step.selector));
    const report = await browser.run<FillReport>(win, fillScript(fields));
    if (!report || report.missing.length > 0) {
      return {
        state: 'needs-you',
        message: `The app couldn't fill: ${report?.missing.join(', ') ?? 'the form'}. Finish it in the window.`,
      };
    }
    // Some forms keep the send button greyed out until a check finishes by itself.
    const submit = recipe.removal.submit ?? 'button[type=submit]';
    if (!(await browser.waitFor(win, submit, 20_000, true))) {
      return {
        state: 'needs-you',
        message:
          "The form is filled in, but its send button isn't ready. If the window shows a check, complete it, then press Try again.",
      };
    }
    await browser.run(win, clickScript(submit));
    await new Promise((r) => setTimeout(r, 3000));

    const success = recipe.removal.success_text?.length
      ? await browser.run<boolean>(win, textOnPageScript(recipe.removal.success_text))
      : false;
    if (success) {
      const request = newRequest(plan);
      setRequest(request);
      if (!win.isDestroyed()) win.close();
      return { state: 'sent', message: `${plan.siteName} accepted the request.`, request };
    }
    return {
      state: 'check-window',
      message:
        "The app filled in and sent the form. If the window asks for more, finish it there, then press I've finished.",
    };
  });

  // When the form's check keeps looping in the app's window, open the form in
  // the user's own browser. The user fills it with the Copy buttons.
  ipcMain.handle('removal:external', async (_event, listingId: unknown) => {
    const plan = isString(listingId, 200)
      ? sessionStore.get().removalPlans?.[listingId]
      : undefined;
    if (!plan) return false;
    await shell.openExternal(plan.formUrl);
    return true;
  });

  // Copies one detail from a removal plan, so the user can paste it into the form.
  ipcMain.handle('clipboard:copy', (_event, listingId: unknown, key: unknown) => {
    const plan = isString(listingId, 200)
      ? sessionStore.get().removalPlans?.[listingId]
      : undefined;
    const field = plan?.fields.find((f) => f.key === key);
    if (!field) return false;
    clipboard.writeText(field.shown);
    return true;
  });

  const newRequest = (plan: RemovalPlan): TrackedRequest => ({
    id: randomUUID(),
    siteId: plan.siteId,
    siteName: plan.siteName,
    listingUrl: plan.listingUrl,
    listingName: stripAge(plan.listingName),
    sentAt: new Date().toISOString(),
    status: 'sent',
  });

  ipcMain.handle('removal:finished', (_event, listingId: unknown) => {
    const plan = isString(listingId, 200)
      ? sessionStore.get().removalPlans?.[listingId]
      : undefined;
    if (!plan) return undefined;
    const existing = allRequests().find(
      (r) => r.siteId === plan.siteId && r.listingUrl === plan.listingUrl,
    );
    const request = existing ?? newRequest(plan);
    setRequest(request);
    return request;
  });

  // Opens a confirmation link the user pasted, only if it belongs to the broker.
  ipcMain.handle('confirm:open', async (_event, requestId: unknown, link: unknown) => {
    const request = allRequests().find((r) => r.id === requestId);
    const recipe = request ? recipeById(request.siteId) : undefined;
    if (!request || !recipe || !isString(link))
      return { ok: false, message: 'Something went wrong.' };
    const url = link.trim();
    if (!isRecipeUrl(recipe, url)) {
      return {
        ok: false,
        message: `That link isn't from ${recipe.name}, so the app won't open it.`,
      };
    }
    const { status } = await browser.open(url, (u) => isRecipeUrl(recipe, u), mainWindow());
    if (status === 0 || status >= 400)
      return { ok: false, message: "The link didn't open. Try again." };
    setRequest({ ...request, status: 'confirmed' });
    return {
      ok: true,
      message: 'Confirmation link opened. Check the window for a success message.',
    };
  });

  ipcMain.handle('tracker:get', () => ({
    on: trackerStore.isOn(),
    available: trackerStore.available(),
    requests: allRequests(),
    due: allRequests().filter((r) => isDue(r, new Date(), options.recheckDays)).length,
  }));

  ipcMain.handle('tracker:turn-on', () => {
    const ok = trackerStore.save(allRequests());
    return { ok };
  });

  ipcMain.handle('tracker:delete-all', () => {
    trackerStore.deleteAll();
    sessionStore.update({ requests: [] });
    return true;
  });

  // Reopens each listing link in a hidden window and records whether it's gone.
  ipcMain.handle('tracker:recheck', async () => {
    for (const request of allRequests()) {
      const recipe = recipeById(request.siteId);
      if (!request.listingUrl || !recipe || request.status === 'removed') continue;
      const page = await browser.read<boolean>(
        request.listingUrl,
        textOnPageScript([request.listingName]),
        (u) => isRecipeUrl(recipe, u),
      );
      const status: TrackStatus = judgeRecheck(request.listingUrl, {
        status: page.status,
        finalUrl: page.finalUrl,
        nameShown: page.data === true,
      });
      setRequest({ ...request, status, lastChecked: new Date().toISOString() });
    }
    return allRequests();
  });

  // Forgets this session: details, results, plans and the broker browser profile.
  ipcMain.handle('session:clear', async () => {
    const keep = trackerStore.isOn() ? allRequests() : [];
    sessionStore.clear();
    sessionStore.update({ requests: keep });
    await browser.wipe();
    return true;
  });

  return browser;
}
