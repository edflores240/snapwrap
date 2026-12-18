import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PRICE, FOUNDERS_CAP, YEAR_SAVING, LADDER, FREE_RULES, peso } from '../lib/pricing.ts';

const sql = readFileSync(new URL('../supabase/migrations/20261220000000_pricing_ladder_founders.sql', import.meta.url), 'utf8');
const old = readFileSync(new URL('../supabase/migrations/20261219000000_plans_promos_referrals.sql', import.meta.url), 'utf8');

test('a year of Pro costs ten months and the saving is what the page says', () => {
    assert.equal(PRICE.proYear, PRICE.pro * 10);
    assert.equal(YEAR_SAVING, PRICE.pro * 2);
    assert.match(LADDER.find((t) => t.id === 'pro').note, new RegExp(peso(YEAR_SAVING).replace('\u20b1', '\\u20b1')));
});

test('the prices the database charges are the prices the page shows', () => {
    const unit = sql.match(/unit := CASE p_kind WHEN 'pro' THEN (\d+) WHEN 'pro_year' THEN (\d+) WHEN 'lifetime' THEN (\d+) ELSE (\d+) END/);
    assert.ok(unit, 'the price line is in the migration');
    assert.deepEqual(unit.slice(1).map(Number), [PRICE.pro, PRICE.proYear, PRICE.lifetime, PRICE.pass]);
});

test('the Founders cap in the database is the cap on the page', () => {
    assert.match(sql, new RegExp(`greatest\\(0, ${FOUNDERS_CAP} - `));
    assert.ok(LADDER.find((t) => t.id === 'lifetime').note.includes(String(FOUNDERS_CAP)));
});

test('the ladder runs from cheapest to dearest and each card has things to read', () => {
    assert.deepEqual(LADDER.map((t) => t.id), ['free', 'pass', 'pro', 'lifetime']);
    for (const t of LADDER) assert.ok(t.features.length >= 3, t.id);
});

test('Lifetime is Pro for good: it takes the end date off, and it cannot be bought twice or past the cap', () => {
    assert.match(sql, /subscription_status = 'pro', subscription_period_end = NULL/);
    assert.match(sql, /already has Founders Lifetime/);
    assert.match(sql, /All Founders Lifetime places are taken/);
});

test('the page does not promise what is not built', () => {
    const text = [...LADDER.flatMap((t) => [t.name, t.note ?? '', ...t.features]), ...FREE_RULES].join(' ').toLowerCase();
    for (const word of ['accept payment', 'take payment', 'pay online', 'voucher', 'custom domain', 'priority', 'unlimited photos', 'support']) assert.ok(!text.includes(word), word);
});

test('the free plan says what it gives and what it does not', () => {
    const text = FREE_RULES.join(' ');
    for (const bit of ['2 events', '30 photos', 'guest camera', 'public page', 'Explore']) assert.ok(text.includes(bit), bit);
});

test('a free public page is allowed, but bookings and Explore are still Pro', () => {
    assert.match(sql, /SELECT coalesce\(\(SELECT NOT public\.is_suspended\(id\) FROM public\.profiles WHERE username = lower\(p_username\)\), false\)/);
    // the rules this file leaves alone still ask for a paid plan
    assert.match(old, /AND public\.effective_plan\(p_profile\) <> 'free'/);
    assert.match(old, /p\.directory_listed AND public\.effective_plan\(p\.id\) <> 'free'/);
});
