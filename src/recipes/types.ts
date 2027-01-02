// The parts of a broker recipe the app uses. The full format is in
// recipes/schema/recipe.schema.json; recipes are checked against it on load.

import type { ProfileKey } from '../profile/profile';

export type Disclosure = 'listing' | 'extra' | 'unknown';

export interface ResultFields {
  item: string;
  name?: string;
  age?: string;
  city?: string;
  state?: string;
  relatives?: string;
  phones?: string;
  link?: string;
  /** Attribute holding the listing address, if not href. */
  link_attr?: string;
}

/** Details a form field can ask for. Some aren't in the profile (yet). */
export type FieldKey = ProfileKey | 'middle_name' | 'phone' | 'listing_url';

export interface RecipeField {
  selector: string;
  value: FieldKey;
  type: 'text' | 'select' | 'checkbox' | 'email' | 'tel';
  required?: boolean;
  disclosure: Disclosure;
  minimal_value?: string;
  notes?: string;
}

export interface Recipe {
  id: string;
  name: string;
  website: string;
  covers?: string[];
  status: 'draft' | 'ready' | 'broken';
  search: {
    method: 'url-template' | 'form' | 'none' | 'manual';
    url?: string;
    sends?: ProfileKey[];
    not_found_text?: string[];
    result_fields?: ResultFields;
  };
  removal: {
    method: 'web-form' | 'email' | 'manual';
    entry_url: string;
    form_url?: string;
    before_form?: { action: 'click-if-present'; selector: string }[];
    fields?: RecipeField[];
    submit?: string;
    captcha?: 'none' | 'sometimes' | 'always' | 'bot-wall';
    success_text?: string[];
    confirmation?: 'none' | 'email-link' | 'record-selection' | 'unknown';
    manual_steps?: string[];
  };
}

/** Host names a recipe's pages may use: its website, covered domains and form pages. */
export function recipeHosts(recipe: Recipe): string[] {
  const hosts = new Set<string>();
  const add = (url: string | undefined): void => {
    if (!url) return;
    try {
      hosts.add(new URL(url).hostname.replace(/^www\./, ''));
    } catch {
      // Not a URL: ignore.
    }
  };
  add(recipe.website);
  add(recipe.removal.entry_url);
  add(recipe.removal.form_url);
  for (const domain of recipe.covers ?? []) hosts.add(domain.replace(/^www\./, ''));
  return [...hosts];
}

/** True if the URL is https (or a local test page) and belongs to one of the recipe's hosts. */
export function isRecipeUrl(recipe: Recipe, url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  const local = parsed.hostname === '127.0.0.1' && parsed.protocol === 'http:';
  if (parsed.protocol !== 'https:' && !local) return false;
  const host = parsed.hostname;
  return recipeHosts(recipe).some((allowed) => host === allowed || host.endsWith(`.${allowed}`));
}
