// Browser check for the operator panel's desktop section, using a fake window.snapwrapDesktop.
// Run: copy desktop-panel.page.tsx.txt to app/optest/page.tsx, start 'next dev -p 3988', run this with PLAYWRIGHT_PATH set, then delete the page.
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const APP = 'http://localhost:3988';
const log = (...a) => console.log(...a);
let fails = 0;
const check = (name, ok, extra = '') => { if (!ok) fails++; log(ok ? 'PASS' : 'FAIL', name, extra); };
const bridge = (opts = {}) => `(() => {
  const calls = []; window.__calls = calls;
  const st = { printer: ${JSON.stringify(opts.saved ?? null)}, kiosk: true, hasExitPin: ${opts.pinSet ? 'true' : 'false'} };
  window.snapwrapDesktop = {
    app: { version: '0.1.0' },
    printers: { list: async () => [{ name: 'DNP_DS620', displayName: 'DNP DS620' }, { name: 'Canon_SELPHY', displayName: 'Canon SELPHY' }] },
    print: async (job) => { calls.push(['print', job]); return ${JSON.stringify(opts.printResult ?? { ok: true })}; },
    settings: { get: async () => ({ ...st }), set: async (p) => { calls.push(['set', p]); if (st.hasExitPin && p.currentPin !== '4321') throw new Error('pin'); if (${opts.setFails ? 'true' : 'false'}) throw new Error('invalid'); Object.assign(st, p); st.hasExitPin = p.exitPin ? true : st.hasExitPin; return { ...st }; } },
  };
})();`;
(async () => {
  const browser = await chromium.launch();
  const mk = async (opts, vp) => { const ctx = await browser.newContext({ viewport: vp || { width: 390, height: 844 } }); const p = await ctx.newPage(); if (opts) await p.addInitScript(bridge(opts)); const errs = []; p.on('pageerror', e => errs.push(e.message)); p.errs = errs; await p.goto(APP + '/optest', { waitUntil: 'networkidle' }); await p.waitForTimeout(500); return p; };
  const calls = (p) => p.evaluate(() => window.__calls);

  // 1. Without the desktop app the section is absent
  let p = await mk(null);
  check('no bridge: no "This computer" section', (await p.getByText('This computer').count()) === 0);
  check('no bridge: the Printing row is still there', (await p.getByText('Printing', { exact: true }).count()) > 0);

  // 2. With the bridge
  p = await mk({});
  check('bridge: section shows', (await p.getByText('This computer').count()) === 1);
  const sel = p.locator('select');
  const opts = await sel.locator('option').allInnerTexts();
  check('bridge: lists both printers and the system default', opts.some(o => /DNP DS620/.test(o)) && opts.some(o => /Canon SELPHY/.test(o)) && opts.some(o => /system default/i.test(o)), JSON.stringify(opts));
  await sel.selectOption({ label: 'DNP DS620' });
  await p.waitForTimeout(200);
  let c = await calls(p);
  check('choosing a printer saves it', c.some(x => x[0] === 'set' && x[1].printer === 'DNP_DS620'), JSON.stringify(c.map(x => x[0] === 'set' ? x[1] : x[0])));
  await p.getByRole('button', { name: /test print/i }).click();
  await p.waitForTimeout(300);
  c = await calls(p);
  const pr = c.find(x => x[0] === 'print');
  check('test print sends one job naming the printer at the paper size', pr && /SnapWrap test print/.test(pr[1].html) && /DNP DS620|DNP_DS620/.test(pr[1].html) && pr[1].widthMm === 101.6 && pr[1].heightMm === 152.4, pr && JSON.stringify([pr[1].widthMm, pr[1].heightMm]));
  check('test print shows "Sent"', (await p.getByText(/Test print sent/i).count()) > 0);
  await sel.selectOption({ label: 'Use system default' });
  await p.waitForTimeout(200);
  c = await calls(p);
  check('system default saves null', c.some(x => x[0] === 'set' && x[1].printer === null));
  await p.getByLabel(/fullscreen kiosk/i).click();
  await p.waitForTimeout(200);
  c = await calls(p);
  check('kiosk toggle saves', c.some(x => x[0] === 'set' && x[1].kiosk === false));
  await p.locator('#op-pin').fill('1234');
  await p.getByRole('button', { name: /save pin/i }).click();
  await p.waitForTimeout(200);
  c = await calls(p);
  check('PIN saves and the panel only says a exit PIN is set', c.some(x => x[0] === 'set' && x[1].exitPin === '1234') && (await p.getByText(/PIN is set/i).count()) > 0 && !(await p.locator('body').innerText()).includes('1234'));
  await p.screenshot({ path: '/tmp/desktop-panel-phone.png', fullPage: false });
  log('errors', p.errs);

  // 3. Failures are shown
  p = await mk({ printResult: { ok: false, error: 'printer_missing', message: 'Printer not found: DNP_DS620. Choose another in the operator panel.' } });
  await p.getByRole('button', { name: /test print/i }).click();
  await p.waitForTimeout(300);
  check('a print failure message is shown', (await p.getByText(/Printer not found/).count()) > 0);
  p = await mk({ setFails: true });
  await p.locator('select').selectOption({ label: 'Canon SELPHY' });
  await p.waitForTimeout(300);
  check('a rejected setting shows a message and keeps the old value', (await p.getByText(/Could not save/i).count()) > 0 && (await p.locator('select').inputValue()) === '');
  p = await mk({ saved: 'Gone_Printer' });
  check('a saved printer that is no longer there is shown as not found', (await p.locator('select').locator('option').allInnerTexts()).some(o => /Gone_Printer.*not found/i.test(o)));

  // 3b. With an exit PIN, settings are locked until the PIN is typed
  p = await mk({ pinSet: true });
  check('PIN set: printer picker is disabled until the PIN is entered', await p.locator('#op-printer').isDisabled());
  await p.locator('#op-unlock').fill('9999'); await p.locator('#op-printer').selectOption({ label: 'DNP DS620' }); await p.waitForTimeout(300);
  check('PIN set: a wrong PIN shows the PIN message', (await p.getByText(/Check the operator PIN/i).count()) > 0);
  await p.locator('#op-unlock').fill('4321'); await p.locator('#op-printer').selectOption({ label: 'DNP DS620' }); await p.waitForTimeout(300);
  c = await calls(p);
  check('PIN set: the right PIN lets the change through and is sent with it', c.some(x => x[0] === 'set' && x[1].printer === 'DNP_DS620' && x[1].currentPin === '4321'));
  check('PIN fields hide what is typed', (await p.locator('#op-pin').getAttribute('type')) === 'password' && (await p.locator('#op-unlock').getAttribute('type')) === 'password');

  // 4. Layout
  p = await mk({}, { width: 1280, height: 800 });
  await p.screenshot({ path: '/tmp/desktop-panel-desk.png' });
  const overflow = await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  check('no horizontal overflow on desktop', !overflow);
  const p2 = await mk({}, { width: 360, height: 640 });
  check('no horizontal overflow on a small phone', !(await p2.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)));
  await browser.close();
  process.exit(fails ? 1 : 0);
})();
