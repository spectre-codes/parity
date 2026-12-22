// The days left and the due date stand next to each other, so both must count the same days, wherever the reader is.
import assert from 'node:assert/strict';
import { afterEach, mock, test } from 'node:test';
import { createElement as h } from 'react';
import { render } from './fake-ui.ts'; // makes the .tsx files loadable
const { Clock, daysLeft } = await import('../ui/src/clock.tsx');
const { Summary } = await import('../ui/src/requests.tsx');

const at = (day: number, hour: number) => Date.UTC(2026, 11, day, hour), NOW = at(20, 12);
const clock = async (dueAt: number, now = NOW, deliveredAt: number | null = null) => {
  mock.timers.enable({ apis: ['Date'], now });
  const page = await render(h(Clock, { requestedAt: at(1, 0), dueAt, country: 'EU', deliveredAt }));
  return { text: page.text(), tone: page.classOf('span').split(' ')[1] };
};
const zone = process.env['TZ'];
afterEach(() => { mock.timers.reset(); if (zone === undefined) delete process.env['TZ']; else process.env['TZ'] = zone; });

test('due today, late from the next day on', async () => {
  for (const [due, left, text, tone] of [
    [at(20, 18), 0, 'Due today', 'warn'], [at(20, 11), 0, 'Due today', 'warn'], // later today, earlier today
    [at(19, 18), -1, '1 day late', 'bad'], [at(18, 18), -2, '2 days late', 'bad'],
    [at(21, 1), 1, '1 day left', 'warn'], [at(25, 18), 5, '5 days left', 'warn'], [at(28, 1), 8, '8 days left', 'info'],
  ] as const) {
    assert.ok(Object.is(daysLeft(due, NOW), left), `${daysLeft(due, NOW)} is not ${left}`); // -0 would pass ===
    const c = await clock(due);
    assert.ok(c.text.startsWith(`${text}due `), c.text);
    assert.equal(c.tone, tone, text);
    mock.timers.reset();
  }
});

test('an answer delivered on the due day is on time, one day later it is not', async () => {
  for (const [delivered, tone] of [[at(18, 9), 'good'], [at(20, 18), 'good'], [at(21, 1), 'bad']] as const) {
    const c = await clock(at(20, 11), at(30, 0), delivered);
    assert.equal(c.tone, tone);
    assert.match(c.text, /^Answered on day \d+due 20 Dec 2026/);
    mock.timers.reset();
  }
});

test('the summary strip counts a request as late from the day after its due date', async () => {
  mock.timers.enable({ apis: ['Date'], now: NOW });
  const row = (key: string, dueAt: number) => ({ key, worker: 'A', category: '', country: 'EU' as const, requestedAt: at(1, 0), dueAt, deliveredAt: null, status: '', done: false, outcome: null });
  const text = (await render(h(Summary, { verdicts: {}, rows: [row('P-1', at(19, 13)), row('P-2', at(20, 11)), row('P-3', at(25, 0))] }))).text();
  assert.match(text, /1 past the deadline/); // 23 hours late
  assert.match(text, /next deadline 20 Dec 2026/);
});

// Each pair puts the clock or the due time on another calendar day in the reader's zone than in UTC.
for (const [name, tz, offset, pairs] of [
  ['UTC-8', 'Etc/GMT+8', 480, [[at(20, 3), at(20, 12)], [at(20, 20), at(20, 2)]]],
  ['UTC+5', 'Etc/GMT-5', -300, [[at(20, 20), at(20, 12)], [at(20, 3), at(20, 22)]]],
] as const) test(`a reader in ${name} sees "Due today" only next to the date it was counted for`, async () => {
  process.env['TZ'] = tz;
  assert.equal(new Date(NOW).getTimezoneOffset(), offset);
  for (const [due, now] of pairs) {
    assert.notEqual(new Date(due).getDate(), new Date(now).getDate()); // in this zone they are two different days
    assert.match((await clock(due, now)).text, /^Due todaydue 20 Dec 2026/);
    mock.timers.reset();
    assert.match((await clock(due, now + 86_400_000)).text, /^1 day latedue 20 Dec 2026/);
    mock.timers.reset();
  }
});
