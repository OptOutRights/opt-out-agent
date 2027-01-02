// Reads search results from a broker page, using the selectors in its recipe.
// The page script only reads text; it never clicks or types.

import type { ResultFields } from '../recipes/types';

export interface RawResult {
  name: string;
  ages: string[];
  cities: string[];
  relatives: string[];
  link?: string;
}

export interface FoundListing extends RawResult {
  id: string;
  siteId: string;
  siteName: string;
  age?: number;
}

/**
 * JavaScript run inside the broker page. Returns RawResult[].
 * Selectors are passed as JSON, so recipe text can't change the script.
 */
export function extractionScript(fields: ResultFields): string {
  return `(() => {
  const f = ${JSON.stringify(fields)};
  const clean = (s) => (s || '').replace(/\\s+/g, ' ').trim().replace(/[,;\\s]+$/, '');
  // innerText skips hidden text, which some sites repeat inside addresses.
  const text = (n) => clean(n ? (n.innerText || n.textContent) : '');
  const all = (root, sel) => sel ? [...root.querySelectorAll(sel)].map(text).filter(Boolean) : [];
  return [...document.querySelectorAll(f.item)].slice(0, 100).map((item) => {
    const linkEl = f.link ? item.querySelector(f.link) : null;
    const href = linkEl ? linkEl.getAttribute(f.link_attr || 'href') : null;
    return {
      name: f.name ? text(item.querySelector(f.name)) : text(item).slice(0, 80),
      ages: all(item, f.age),
      cities: all(item, f.city),
      relatives: all(item, f.relatives).slice(0, 20),
      link: href ? new URL(href, location.href).href : undefined,
    };
  });
})()`;
}

/** Finds an age such as "Age 52" or "52 years old" in the given texts. */
export function findAge(texts: string[]): number | undefined {
  for (const text of texts) {
    const match =
      /\bage\s*:?\s*(\d{1,3})\b/i.exec(text) ?? /\b(\d{1,3})\s*(?:years old|yrs)\b/i.exec(text);
    if (match) {
      const age = Number(match[1]);
      if (age >= 16 && age <= 120) return age;
    }
  }
  return undefined;
}

/** Removes ", Age 52" and similar from a displayed name. */
export function stripAge(name: string): string {
  return name.replace(/,?\s*\bage\s*:?\s*\d{1,3}\b.*$/i, '').trim();
}

/**
 * True if the page text says there are no results. A phrase must not be part
 * of a longer number or word: "0 Records Found" doesn't match "250 Records Found".
 */
export function saysNotFound(pageText: string, notFoundText: string[] = []): boolean {
  const text = pageText.toLowerCase();
  return notFoundText.some((phrase) => {
    const want = phrase.toLowerCase();
    for (let i = text.indexOf(want); i !== -1; i = text.indexOf(want, i + 1)) {
      const before = text[i - 1];
      if (before === undefined || !/[a-z0-9]/.test(before)) return true;
    }
    return false;
  });
}
