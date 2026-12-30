# Opt-Out Agent: Architecture and Version 1 Plan

> Status: **draft for discussion.** Items marked **(to confirm)** still need a decision.

## 1. Goal

Opt-Out Agent is a free, open-source app that helps people find and remove their personal information from public data broker websites. It runs on the user's own device. The user decides which sites are searched, what information is shared, and which removal requests are sent.

Our users include activists and journalists who face doxxing and repression, so the design assumes that **any data sent or stored is a risk**. Every step should share and keep as little as possible.

## 2. Principles

| Principle | What it means in practice |
|---|---|
| Free, open source, self-hostable | Apache 2.0. No paid services and no accounts. |
| Runs on the user's device | No central server and no central storage of personal information. |
| Minimal inputs | First name, last name and an email address (personal, work or masked). Everything else is optional. |
| Public brokers only | Only brokers whose listings can be found through their own search or through search engines. |
| Approval before searching | The user sees every site that will be queried and exactly what will be sent to it, and approves before anything runs. |
| Approval before removing | Every removal request is previewed and approved before it is sent. |
| Flag extra disclosures | If a broker's form asks for information that is not already on the public listing, the app warns the user and lets them decide. |
| Nothing kept by default | Personal information, screenshots and search history are kept only for the session, unless the user opts in. |
| Simple for non-technical users | A normal installer and plain-language screens. No command line. |

## 3. How it works

```mermaid
flowchart LR
    A[1. Profile] --> B[2. Search plan<br/>user approves]
    B --> C[3. Search]
    C --> D[4. Review matches<br/>That's me / Not me]
    D --> E[5. Removal plan<br/>user approves,<br/>extra disclosures flagged]
    E --> F[6. Submit]
    F --> G[7. Verify<br/>optional, needs opt-in]
```

1. **Profile.** The user enters first name, last name and email. Optional details (city, state, age range) are asked for only when a broker needs them.
2. **Search plan.** The app lists every site it will query, including search engines such as Google and Bing, and the exact details it will send to each one, for example "Spokeo: first name, last name, state". The user can untick sites or details. Nothing runs until they approve.
3. **Search.** For each approved site, the app follows the broker's recipe to search for listings in an automated browser.
4. **Review matches.** Simple rules score each candidate listing (for example, the name and city must both appear). The user marks each listing "That's me" or "Not me". The user always has the final say.
5. **Removal plan.** For each confirmed listing, the app shows what the opt-out form will send. Fields that are **not already on the listing** are flagged with a plain warning (for example, "This reveals your current workplace"). The user approves, edits or skips each request.
6. **Submit.** The app fills in the opt-out form by following the recipe. The user solves any CAPTCHA in a visible window. The app looks for a success message; if there is none, the request is marked "not confirmed", never "done".
7. **Verify (optional).** If the user has opted in to keep listing links, the app searches again after 2–4 weeks. A listing counts as removed only if it was seen before and is gone now.

## 4. Components

| Component | Responsibility |
|---|---|
| Desktop app (UI) | Setup, search plan, match review, removal plan, progress screens |
| Recipe library | One file per broker, downloaded from this repo; contains no personal data |
| Search runner | Follows search recipes in an automated browser (Playwright) |
| Matcher | Rule-based scoring of candidate listings |
| Disclosure checker | Compares what a form asks for with what the listing already shows |
| Form filler | Follows removal recipes; stops and falls back to manual if anything does not match |
| Session store | Holds personal data in memory; wiped when the session ends |
| Optional encrypted store | Only if the user opts in; see section 6 |

**Proposed tech stack:** a desktop app built with **Electron** and **TypeScript**, using **Playwright** for browser automation.

- **Why a desktop app rather than a browser extension:** the app can run searches and removals in a separate, fresh browser profile that is deleted after each session. An extension would run inside the user's everyday browser, so broker visits could stay in their browsing history and be linked to their logged-in accounts, which is a risk if the device is seized or compromised. A desktop app also does not depend on browser-store approval. An extension can be considered later.
- **Why Electron rather than Tauri:** Playwright runs on Node.js, which Electron includes, so the whole app can be written in TypeScript, the language of Opt Out Rights' other projects. Tauri produces smaller installers, but its backend is Rust, and Playwright would need a separate Node.js helper process. Electron must be configured securely (context isolation on, Node integration off in the UI).

## 5. Recipes

A **recipe** is one technical file per broker that tells the app how to search the broker and how to fill in its opt-out form. Recipes are written once, reviewed by a person, and then used by every user's app.

```yaml
broker_id: example-broker
covers: [example-broker, sister-site-a, sister-site-b]  # brokers sharing this form
method: search-then-form        # search-then-form | direct-form | email | manual
search:
  url: "https://example-broker.com/search?fn={first_name}&ln={last_name}&st={state}"
  needs: [first_name, last_name, state]
  listing_pattern: "/person/"
  not_found_text: "No results"
  result_fields:                  # where the listing shows each detail
    name: ".result .name"
    city: ".result .location"
    age: ".result .age"
form:
  url: "https://example-broker.com/optout"
  fields:
    "#listing-url": listing_url
    "#email": email
  submit: "button[type=submit]"
captcha: sometimes               # none | sometimes | always
success_text: "Request received"
status: draft                    # draft | ready
last_verified: 2026-12-29
```

- **Drafting:** a team-side script opens public opt-out pages without typing or submitting anything, lists the form fields, and drafts a recipe. The team may use Claude for this step, because it only reads public pages and never sees user data.
- **Review:** a person checks every draft. Volunteers may test recipes with their own details, with consent, to confirm what happens after submitting.
- **Health check:** a scheduled job reopens each form and flags recipes whose page has changed.
- **Coverage levels:** 1) a reviewed recipe (automatic), 2) a generic form filler with a preview, 3) guided manual steps.
- **Licensing:** recipes are original work under Apache 2.0. We take ideas from Spectral but do not copy its AGPL code or recipes. Code from MIT-licensed projects (Auto Identity Remove, Find My Footprint) may be reused with its copyright notice kept.

## 6. Data and privacy

| Data | Default | With opt-in |
|---|---|---|
| Profile (names, email, optional details) | Memory only, wiped at the end of the session | Encrypted local file |
| Search results and screenshots | Memory only, wiped | Encrypted local file |
| Search history | Not kept | Encrypted local file |
| Listing links and request status (for re-checks) | Not kept | Encrypted local file, deletable at any time (see below) |

- The automated browser uses a **fresh profile** for each session and deletes it afterwards, so cookies and cache are not left behind.
- Removal requests send **only what the listing already shows**, unless the user approves an extra disclosure.
- A masked email (for example SimpleLogin or iCloud Hide My Email) is recommended for requests and confirmations.
- Untrusted page content never controls what is sent; every action follows a reviewed recipe.

**Keeping listing links for re-checks.** Users can choose to keep their listing links so the app can check later whether a listing was removed. This is:

- **Strictly opt-in:** off by default, and the app works fully without it.
- **Encrypted locally:** stored only on the user's device, never sent anywhere.
- **Easy to delete:** one action deletes everything kept, at any time.
- **Explained before it is turned on:** the app shows exactly what will be kept and why. Listing links can contain identifying information, such as a name and city in the web address, so the app says this plainly. Some brokers have no listing link (for example InfoTracer), so re-checking them means searching again with the user's name; the app lists which brokers this applies to.

## 7. Version 1 scope

Version 1 aims to get a working app into people's hands quickly, so it can be tested and improved.

**In:**
- Profile, search plan, search, match review, removal plan, submit
- Rule-based matching (no AI)
- Extra-disclosure warnings
- Session-only storage by default
- Recipes for a first set of US brokers. There is no priority list yet, so version 1 starts with the shared opt-out forms: 15 shared forms cover 154 of the 386 public brokers in the broker directory
- Guided manual steps for brokers without a reviewed recipe

**Later:**
- Local AI for interpreting opt-out requirements, spotting unnecessary disclosures, and explaining broker responses and outstanding verification steps
- Verification and scheduled re-checks
- Broker priorities based on doxxing and repression risk, identified with activists and journalists
- Non-US brokers

## 8. Version 1 task list

**Recipes**
- [ ] Define the recipe format as a schema, with validation
- [ ] Build the recipe drafter script (read-only)
- [ ] Write and review recipes for the first broker set
- [ ] Add the weekly recipe health check

**App**
- [ ] Set up the project skeleton (tech stack to confirm)
- [ ] Profile screen (session-only)
- [ ] Search plan screen: list sites and the details sent to each; approve or untick
- [ ] Search runner using recipes, with a fresh browser profile per session
- [ ] Matcher (rules) and match review screen
- [ ] Disclosure checker and removal plan screen
- [ ] Form filler with CAPTCHA hand-off, success detection and manual fallback
- [ ] Guided manual steps for brokers without a reviewed recipe
- [ ] End-of-session wipe

**Quality and release**
- [ ] False-match test set to measure the matching rules
- [ ] Volunteer testing with consent
- [ ] Installers for macOS and Windows
- [ ] Plain-language user guide

## 9. Open questions

None at the moment. Re-checks were decided: see "Keeping listing links for re-checks" in section 6.
