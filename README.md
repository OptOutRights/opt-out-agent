# opt-out-agent
A free, open-source AI agent that helps you find and remove your personal information from data broker websites. AI runs entirely on your device, and you control which sites are searched and what information is shared.

## Status

Early development. The full version 1 path works for two brokers (USPhonebook and PeopleSearchNow, recipes still drafts): search plan → search in a hidden app window → match review → removal plan with disclosure warnings → the app fills and sends the opt-out form after approval → confirmation link → opt-in encrypted tracking with re-checks → end-of-session wipe. Search engines open in the user's own browser, because they block automated searches. If a broker shows a check such as "Verify you are human", the app opens it in a window for the user to complete, then reads the results. Run `npm run test:e2e` to drive the whole path against a pretend broker on your computer. Features are tracked in the [v1 issues](https://github.com/OptOutRights/opt-out-agent/issues). See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for the design and [`recipes/`](recipes/) for the broker recipe format.

## Run it locally

You need [Node.js](https://nodejs.org/) 22 or later.

```bash
git clone https://github.com/OptOutRights/opt-out-agent.git
cd opt-out-agent
npm install
npx playwright install chromium   # browser used for broker searches and opt-out forms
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

The same checks run on every pull request (GitHub Actions, on Linux, macOS and Windows).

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
