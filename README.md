# opt-out-agent
A free, open-source AI agent that helps you find and remove your personal information from data broker websites. AI runs entirely on your device, and you control which sites are searched and what information is shared.

## Status

Early development. The full version 1 path works for seven brokers (USPhonebook, PeopleSearchNow, SmartBackgroundChecks, USA People Search, FamilyTreeNow, Whitepages and AllPeople; recipes still drafts): search plan → search in a hidden app window → match review → removal plan with disclosure warnings → the app fills and sends the opt-out form after approval → confirmation link → opt-in encrypted tracking with re-checks → end-of-session wipe. Search engines open in the user's own browser, because they block automated searches; each click searches only people-search sites from the [broker directory](https://github.com/OptOutRights/broker-directory), 10 at a time. If a broker shows a check such as "Verify you are human", the app opens it in a window for the user to complete. If the check keeps looping there, the user can search or fill the form in their own browser instead, with Copy buttons for each approved detail. Links the user finds themselves can be pasted into the app: it adds them for removal if it has a recipe for that site, or shows the broker's opt-out page from the directory. Run `npm run test:e2e` to drive the whole path against a pretend broker on your computer. Features are tracked in the [v1 issues](https://github.com/OptOutRights/opt-out-agent/issues). See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for the design and [`recipes/`](recipes/) for the broker recipe format.

## Download and install

Installers are attached to each [GitHub Release](https://github.com/OptOutRights/opt-out-agent/releases):

- **Mac:** `Opt-Out-Agent-<version>-mac-arm64.dmg` for Apple Silicon (M1 and later), `-mac-x64.dmg` for Intel. Open the `.dmg` and drag Opt-Out Agent into Applications.
- **Windows:** `Opt-Out-Agent-<version>-windows-setup.exe`. Run it and follow the steps.

The installers are **not code-signed yet**, so the first time you open the app your computer shows a warning:

- **Mac** ("cannot be opened" or "unidentified developer"): click **Done**, then open **System Settings → Privacy & Security**, scroll down, and click **Open Anyway** next to Opt-Out Agent.
- **Windows** ("Windows protected your PC"): click **More info**, then **Run anyway**.

## Run it from the source code

You need [Node.js](https://nodejs.org/) 22 or later.

```bash
git clone https://github.com/OptOutRights/opt-out-agent.git
cd opt-out-agent
npm install
npx playwright install chromium   # only needed for the tests
npm start                         # builds the app and opens its window
```

## Development

| Command | What it does |
|---|---|
| `npm start` | Build and open the app |
| `npm test` | Run the tests |
| `npm run lint` | Check the code with ESLint |
| `npm run format` | Format the code with Prettier (`format:check` only checks) |
| `npm run typecheck` | Check TypeScript types |
| `npm run validate:recipes` | Check every file in `recipes/brokers/` against the recipe schema |
| `node scripts/import-directory.mjs <brokers.csv>` | Rebuild `recipes/directory.json` from the [broker directory](https://github.com/OptOutRights/broker-directory) (CC BY 4.0, Opt Out Rights Foundation) |
| `npm run test:human` | Go through every screen like a person (finds buttons by their words, types, takes a screenshot per step), against pretend brokers. Report in `e2e-report/report.md`. Slower: `HUMAN_PAUSE=1500 npm run test:human` |
| `npm run test:journeys` | 22 short journeys that try the other buttons, boxes and combinations (empty or wrong details, Back, unticking, no results, "Not me", pasted links, check windows, guided recipes, failed forms, re-check results, no secure storage, quitting). Report in `e2e-report/journeys.md` |
| `npm run test:e2e` | Drive the whole app against a pretend broker on your computer |
| `npm run dist:mac` / `npm run dist:win` | Build the installers into `out/` (a Mac can only build Mac installers; Windows, only Windows ones) |

The same checks run on every pull request (GitHub Actions, on Linux, macOS and Windows).

**Releasing:** push a version tag (for example `git tag v0.1.0 && git push origin v0.1.0`). The Release workflow builds the Mac and Windows installers, checks that the Mac app opens, and attaches them to a draft GitHub Release for a maintainer to publish.

### Project layout

| Folder | Contents |
|---|---|
| `src/main/` | Electron main process: creates the app window with secure settings |
| `src/preload/` | The only bridge between the window and the rest of the app |
| `src/renderer/` | The app's screens (HTML, CSS, TypeScript) |
| `src/automation/` | Playwright helpers; each session uses a fresh browser profile that is deleted on close |
| `src/recipes/` | Recipe validation |
| `recipes/` | Broker recipes and their schema |
| `tests/` | Tests (Vitest) |

<sub>Built by <a href="https://github.com/OptOutRights">OptOutRights</a> · Apache-2.0 · No tracking, no telemetry, no accounts.<br>
