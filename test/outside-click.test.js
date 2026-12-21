// Outside click / Escape closes the open comment box (composer or pin card).
// Typed drafts are never dropped silently: the reviewer is asked first.
// Run: npm test
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const SRC = fs.readFileSync(path.join(__dirname, '..', 'reviewplz.js'), 'utf8');
const COMMENTS = [
  { id: 'c1', sel: '#title', fx: 0.5, fy: 0, path: '/', text: 'first', author: 'A', ts: 1, resolved: 0 },
  { id: 'c2', sel: '#para', fx: 0.5, fy: 0, path: '/', text: 'second', author: 'B', ts: 2, resolved: 0 },
];

async function setup(t, { confirmAnswer = false } = {}) {
  const dom = new JSDOM(
    '<!doctype html><html><head></head><body>' +
      '<h1 id="title">Title</h1><p id="para">Paragraph</p><a id="link" href="#x">Link</a>' +
      '</body></html>',
    { url: 'http://localhost/?review=demo', runScripts: 'outside-only', pretendToBeVisual: true }
  );
  const w = dom.window;
  t.after(() => w.close());
  w.localStorage.setItem('rpz-name', 'Tester'); // skip the identity gate
  const confirms = [];
  w.confirm = (msg) => { confirms.push(msg); return confirmAnswer; };
  w.fetch = (url) => {
    const list = String(url).indexOf('/comments?') >= 0 ? COMMENTS.map((c) => ({ ...c })) : [];
    return Promise.resolve({ ok: true, json: () => Promise.resolve(list) });
  };
  w.eval(SRC);
  await new Promise((r) => setTimeout(r, 0)); // let the board load
  const d = w.document;
  const $ = (s) => d.querySelector(s);
  const $$ = (s) => d.querySelectorAll(s);
  const click = (el) => el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true, clientX: 20, clientY: 20 }));
  const esc = () => (d.activeElement || d.body).dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  const pins = () => [...$$('.rpz-pin')];
  assert.equal(pins().length, 2, 'fixture pins rendered');
  return { w, d, $, $$, click, esc, pins, confirms };
}

test('opening a second pin closes the first pin card', async (t) => {
  const { $$, click, pins } = await setup(t);
  click(pins()[0]);
  click(pins()[1]);
  const cards = $$('.rpz-card');
  assert.equal(cards.length, 1);
  assert.equal(cards[0].querySelector('.tx').textContent, 'second');
});

test('clicking a pin again closes its own card', async (t) => {
  const { $$, click, pins } = await setup(t);
  click(pins()[0]);
  click(pins()[0]);
  assert.equal($$('.rpz-card').length, 0);
});

test('clicking a pin while composing closes the empty composer', async (t) => {
  const { $, $$, click, pins, confirms } = await setup(t);
  click($('#para'));
  assert.ok($('#rpz-composer'));
  click(pins()[0]);
  assert.equal($$('#rpz-composer').length, 0);
  assert.equal($$('.rpz-card').length, 1);
  assert.equal(confirms.length, 0);
});

test('page click elsewhere swaps an empty composer for a new one', async (t) => {
  const { $, $$, click, confirms } = await setup(t);
  click($('#title'));
  click($('#para'));
  assert.equal($$('#rpz-composer').length, 1);
  assert.equal(confirms.length, 0);
});

test('page click closes an open card', async (t) => {
  const { $, $$, click, pins } = await setup(t);
  click(pins()[0]);
  click($('#para'));
  assert.equal($$('.rpz-card').length, 0);
});

test('clicking a link closes an empty composer', async (t) => {
  const { $, $$, click, confirms } = await setup(t);
  click($('#para'));
  click($('#link'));
  assert.equal($$('#rpz-composer').length, 0);
  assert.equal(confirms.length, 0);
});

test('page click in Browsing mode closes an empty composer', async (t) => {
  const { $, $$, click } = await setup(t);
  click($('#para'));
  click($('#rpz-mode')); // ✏️ Commenting → 👆 Browsing
  click($('#title'));
  assert.equal($$('#rpz-composer').length, 0);
});

test('Escape closes an empty composer', async (t) => {
  const { $, $$, click, esc, confirms } = await setup(t);
  click($('#para'));
  esc();
  assert.equal($$('#rpz-composer').length, 0);
  assert.equal(confirms.length, 0);
});

test('Escape closes an open card', async (t) => {
  const { $$, click, esc, pins } = await setup(t);
  click(pins()[0]);
  esc();
  assert.equal($$('.rpz-card').length, 0);
});

test('typed draft: outside click asks, and Cancel keeps the draft', async (t) => {
  const { $, $$, click, confirms } = await setup(t, { confirmAnswer: false });
  click($('#para'));
  $('#rpz-composer textarea').value = 'my draft';
  const notCancelled = click($('#title'));
  assert.equal(confirms.length, 1);
  assert.equal($$('#rpz-composer').length, 1);
  assert.equal($('#rpz-composer textarea').value, 'my draft');
  assert.equal(notCancelled, false, 'click swallowed so a link cannot navigate the draft away');
});

test('typed draft: OK discards it and opens the new composer', async (t) => {
  const { $, $$, click, confirms } = await setup(t, { confirmAnswer: true });
  click($('#para'));
  $('#rpz-composer textarea').value = 'my draft';
  click($('#title'));
  assert.equal(confirms.length, 1);
  assert.equal($$('#rpz-composer').length, 1);
  assert.equal($('#rpz-composer textarea').value, '');
});

test('typed draft: Escape asks, and Cancel keeps the draft', async (t) => {
  const { $, click, esc, confirms } = await setup(t, { confirmAnswer: false });
  click($('#para'));
  $('#rpz-composer textarea').value = 'my draft';
  esc();
  assert.equal(confirms.length, 1);
  assert.equal($('#rpz-composer textarea').value, 'my draft');
});

test('typed reply: outside click asks, and Cancel keeps the card', async (t) => {
  const { $, $$, click, pins, confirms } = await setup(t, { confirmAnswer: false });
  click(pins()[0]);
  $('.rpz-card .rep').value = 'my reply';
  click($('#para'));
  assert.equal(confirms.length, 1);
  assert.equal($$('.rpz-card').length, 1);
  assert.equal($('.rpz-card .rep').value, 'my reply');
  assert.equal($$('#rpz-composer').length, 0);
});

test('untouched edit box is not a draft: outside click closes without asking', async (t) => {
  const { $, $$, click, pins, confirms } = await setup(t);
  click(pins()[0]);
  click($('.rpz-card .edit'));
  click($('#para'));
  assert.equal(confirms.length, 0);
  assert.equal($$('.rpz-card').length, 0);
});
