// A pretend data broker for the end-to-end test. Listens on 127.0.0.1 only,
// on a free port, so the test never contacts a real broker.

import http from 'node:http';

const page = (body) => `<!doctype html><html><body>${body}</body></html>`;

export function startFakeBroker() {
  // listingCode: the status the listing page answers with, for re-check tests.
  const state = { removed: false, forms: [], listingCode: 200 };
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    let body = '';
    req.on('data', (chunk) => (body += chunk));
    req.on('end', () => {
      const send = (code, html) => {
        res.writeHead(code, { 'content-type': 'text/html' });
        res.end(page(html));
      };
      if (url.pathname === '/search/ada-lee/california') {
        const link = state.removed ? '' : '<a class="go" href="/listing/ada-lee-1">View</a>';
        return send(
          200,
          `<h1>3 Records Found</h1>
          <div class="card"><h3 class="nm">Ada M Lee, Age 34</h3><span class="ct">Oakland, CA</span><span class="ct">Fresno, CA</span><a class="rel">Ben Lee</a>${link}</div>
          <div class="card"><h3 class="nm">Ada Lee, Age 71</h3><span class="ct">San Diego, CA</span><a class="go" href="/listing/ada-lee-2">View</a></div>
          <div class="card"><h3 class="nm">Adam Leeds, Age 40</h3><span class="ct">Oakland, CA</span><a class="go" href="/listing/adam-leeds">View</a></div>`,
        );
      }
      if (url.pathname.startsWith('/search/')) return send(404, '<h1>0 Records Found</h1>');
      // A broker whose bot check never lets the app through.
      if (url.pathname.startsWith('/checked/')) {
        res.writeHead(403, { 'content-type': 'text/html' });
        return res.end(
          '<!doctype html><html><head><title>Just a moment...</title></head><body>Verify you are human</body></html>',
        );
      }
      if (url.pathname === '/listing/ada-lee-1') {
        if (state.listingCode !== 200) return send(state.listingCode, 'Server error');
        return state.removed ? send(404, 'Not found') : send(200, '<h1>Ada M Lee, Age 34</h1>');
      }
      if (url.pathname === '/optout' && req.method === 'GET') {
        return send(
          200,
          `<form method="post" action="/optout/next">
          <input id="firstName" name="f"><input id="lastName" name="l"><input id="email" name="e" type="email">
          <select id="state" name="s"><option value="">Choose</option><option value="CA">California</option><option value="TX">Texas</option></select>
          <button type="submit">Next</button></form>`,
        );
      }
      // A form with an extra, optional City box, and a form page that fails.
      if (url.pathname === '/optout2' && req.method === 'GET') {
        return send(
          200,
          `<form method="post" action="/optout/next">
          <input id="firstName" name="f"><input id="lastName" name="l"><input id="email" name="e" type="email">
          <input id="city" name="c">
          <select id="state" name="s"><option value="">Choose</option><option value="CA">California</option></select>
          <button type="submit">Next</button></form>`,
        );
      }
      if (url.pathname === '/broken-form') return send(500, 'Server error');
      if (url.pathname === '/optout/next' && req.method === 'POST') {
        state.forms.push(Object.fromEntries(new URLSearchParams(body)));
        return send(200, '<h1>Your request has been received</h1>');
      }
      if (url.pathname === '/confirm') {
        state.removed = true;
        return send(200, '<h1>Request confirmed</h1>');
      }
      send(404, 'Not found');
    });
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      resolve({ port: server.address().port, state, close: () => server.close() });
    });
  });
}

export const testRecipe = (port) => `schema_version: 1
id: testbroker
name: Test Broker
website: http://127.0.0.1:${port}
covers: ["127.0.0.1"]
region: [US]
automation: full
status: draft
last_verified: 2026-12-31
search:
  method: url-template
  url: "http://127.0.0.1:${port}/search/{first_name}-{last_name}/{state}"
  sends: [first_name, last_name, state]
  not_found_text: ["0 Records Found"]
  result_fields:
    item: "div.card"
    name: "h3.nm"
    city: "span.ct"
    relatives: "a.rel"
    link: "a.go"
removal:
  method: web-form
  entry_url: http://127.0.0.1:${port}/optout
  submit: "button[type='submit']"
  captcha: none
  confirmation: email-link
  success_text: ["Your request has been received"]
  fields:
    - { selector: "#firstName", value: first_name, type: text, required: true, disclosure: listing }
    - { selector: "#lastName", value: last_name, type: text, required: true, disclosure: listing }
    - { selector: "#email", value: email, type: email, required: true, disclosure: extra }
    - { selector: "#state", value: state, type: select, required: true, disclosure: listing }
`;

// A second pretend broker that always shows a bot check.
export const checkRecipe = (port) => `schema_version: 1
id: checkbroker
name: Check Broker
website: http://127.0.0.1:${port}
covers: ["127.0.0.1"]
region: [US]
automation: full
status: draft
last_verified: 2026-12-31
search:
  method: url-template
  url: "http://127.0.0.1:${port}/checked/{first_name}-{last_name}"
  sends: [first_name, last_name]
  result_fields:
    item: "div.card"
    name: "h3.nm"
removal:
  method: web-form
  entry_url: http://127.0.0.1:${port}/optout
  submit: "button[type='submit']"
  captcha: sometimes
  confirmation: email-link
  fields:
    - { selector: "#firstName", value: first_name, type: text, required: true, disclosure: listing }
`;
