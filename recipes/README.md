# Broker recipes

A **recipe** is one file that tells Opt-Out Agent how to search a data broker and how to submit a removal request. Many brokers share the same opt-out form, so one recipe can cover a whole group of brokers.

Recipes contain **no personal data**. They only name the details the app needs (such as `first_name`); the app fills those in on the user's device, after the user approves.

```
recipes/
├── schema/recipe.schema.json   # the format every recipe must follow
└── brokers/                    # one YAML file per recipe; file name = id
    ├── infotracer.yaml         # 56 brokers, full automation (draft)
    ├── staterecords.yaml       # 48 brokers, full automation (draft)
    └── truthfinder.yaml        # 16 brokers, guided manual (bot check)
```

These first three recipes cover 120 of the 386 public brokers in the [broker directory](https://github.com/OptOutRights/broker-directory).

## Main parts of a recipe

| Part | What it says |
|---|---|
| `covers` | The broker names, as written in the broker directory, that share this opt-out form |
| `automation` | Coverage level: `full` (the app follows the recipe), `generic` (generic form filler with a preview) or `manual` (guided steps) |
| `status` | `draft` (not yet tested), `ready` (tested by a person) or `broken` (the page changed) |
| `search` | How to search the broker, and `sends`: every detail the search sends, shown to the user in the search plan |
| `removal` | Where the form is, which detail goes in each box, the submit button, CAPTCHA and confirmation type |
| `email_fallback` | The broker's privacy email, if the form cannot be used |
| `sources` | The public pages used to write the recipe, with dates |

## Disclosure flags

Every form field has a `disclosure` value, so the app can warn users before they share something new:

- `listing`: the broker normally already shows this detail on its listing. The app still compares it with the listing it found.
- `extra`: not normally on the listing. The app always flags it and asks the user.
- `unknown`: not yet checked. The app treats it as `extra`.

A field can also have a `minimal_value`: an option that reveals less, such as InfoTracer's "All States". The app offers it as the default.

## Adding or changing a recipe

1. Read the broker's public opt-out pages **without typing or submitting anything**.
2. Copy an existing recipe, change it, and keep `status: draft`.
3. Record every page you used in `sources`, with the date.
4. Check the file against `schema/recipe.schema.json` with any JSON Schema (draft 2020-12) validator.
5. A recipe becomes `ready` only after a person has tested it. Volunteers may test with their own details, with their consent, to confirm what happens after submitting.

Recipes are original work under the project's Apache 2.0 licence. Do not copy recipes or code from AGPL-licensed projects such as Spectral.
