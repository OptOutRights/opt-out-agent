// JavaScript run inside the opt-out page to fill the form. Values are passed as
// JSON, so nothing from a recipe or the user can change the script itself.

import type { RemovalField } from './removal-plan';

export interface FillReport {
  filled: string[];
  missing: string[];
}

export function fillScript(
  fields: Pick<RemovalField, 'selector' | 'key' | 'value' | 'type'>[],
): string {
  return `(() => {
  const fields = ${JSON.stringify(fields)};
  const report = { filled: [], missing: [] };
  for (const f of fields) {
    const el = document.querySelector(f.selector);
    if (!el) { report.missing.push(f.key); continue; }
    if (f.type === 'checkbox') {
      if (!el.checked) el.click();
    } else if (el.tagName === 'SELECT') {
      const option = [...el.options].find((o) => o.value.toLowerCase() === f.value.toLowerCase() || o.textContent.trim().toLowerCase() === f.value.toLowerCase());
      if (!option) { report.missing.push(f.key); continue; }
      el.value = option.value;
    } else {
      const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, f.value);
    }
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    report.filled.push(f.key);
  }
  return report;
})()`;
}

/** Clicks an element if it exists. Returns true if it was clicked. */
export function clickScript(selector: string): string {
  return `(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return false; el.click(); return true; })()`;
}

/** True if any of the texts appears on the page. */
export function textOnPageScript(texts: string[]): string {
  return `(() => { const t = document.body ? document.body.innerText.toLowerCase() : ''; return ${JSON.stringify(
    texts.map((s) => s.toLowerCase()),
  )}.some((s) => t.includes(s)); })()`;
}
