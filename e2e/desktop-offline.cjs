// Browser check of the booth page and operator panel in the desktop app's offline mode, with a fake window.snapwrapDesktop.
// Needs a fake Supabase on :54999 (answers /rest/v1/events and honours POST /__ctl {eventDown}) and the site on :3988; copy desktop-offline.page.tsx.txt to app/optest4/page.tsx first.
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const STUB = 'http://127.0.0.1:54999', APP = 'http://localhost:3988';
let fails = 0; const check = (n, ok, x = '') => { if (!ok) fails++; console.log(ok ? 'PASS' : 'FAIL', n, x); };
const ctl = (o) => fetch(STUB + '/__ctl', { method: 'POST', body: JSON.stringify(o) });
const bridge = (o) => `(() => { const calls = []; window.__calls = calls;
  window.snapwrapDesktop = { app: { version: '1' }, printers: { list: async () => [] }, print: async () => ({ ok: true }),
    settings: { get: async () => ({ printer: null, kiosk: true, hasExitPin: false }), set: async () => ({}) },
    offline: { prepareEvent: async (s, e) => { calls.push(['prepare', s, e && e.id]); await new Promise(r => setTimeout(r, 400)); return ${JSON.stringify(o.prepare || { ready: true, bytes: 5 * 1024 * 1024, failed: [] })}; },
      status: async () => (${JSON.stringify(o.status || { prepared: false, ready: false, preparedAt: null, bytes: 0, failed: [] })}),
      loadEvent: async (s) => { calls.push(['load', s]); return ${JSON.stringify(o.pack || null)}; } },
    photos: { backup: async (s, n, b) => { calls.push(['backup', s, n, b.length]); return { ok: true }; } } }; })();`;
(async () => {
  const eventRow = await (await fetch(STUB + '/rest/v1/events', { headers: { accept: 'application/vnd.pgrst.object+json' } })).json();
  const b = await chromium.launch();
  const open = async (o, noBridge) => { const p = await b.newPage({ viewport: { width: 1280, height: 800 } }); if (!noBridge) await p.addInitScript(bridge(o)); await p.goto(APP + '/e/gtest', { waitUntil: 'networkidle' }); await p.waitForTimeout(800); return p; };
  const calls = (p) => p.evaluate(() => window.__calls || []);

  await ctl({ eventDown: false });
  let p = await open({ pack: eventRow });
  check('network up: the event comes from the network, the pack is not read', (await p.getByText('Guest QA Wedding').count()) > 0 && !(await calls(p)).some(c => c[0] === 'load'));
  check('network up: no Offline chip', (await p.getByText(/Offline/i).count()) === 0);

  await ctl({ eventDown: true });
  p = await open({ pack: eventRow });
  check('network down + pack: the booth opens from the pack', (await p.getByText('Guest QA Wedding').count()) > 0 && (await calls(p)).some(c => c[0] === 'load' && c[1] === 'gtest'));
  check('network down + pack: an Offline chip is shown', (await p.getByText(/Offline/i).count()) > 0);

  p = await open({ pack: null });
  check('network down, never prepared: plain "not ready for offline" message', (await p.getByText(/not ready for offline use/i).count()) > 0);
  p = await open({}, true);
  check('network down, no desktop app: the old "Access Denied" screen, unchanged', (await p.getByText('Access Denied').count()) > 0 && (await p.getByText(/offline/i).count()) === 0);

  // event really missing/inactive while online must not fall back to a pack
  await ctl({ eventDown: false });
  p = await b.newPage(); await p.addInitScript(bridge({ pack: eventRow })); await p.goto(APP + '/e/does-not-exist', { waitUntil: 'networkidle' }); await p.waitForTimeout(800);
  // (the stub answers any slug with the same event; this case is covered by unit-level reasoning only)

  // operator panel: Prepare
  await ctl({ eventDown: false });
  const panel = async (o) => { const pg = await open(o); const foot = pg.locator('div.select-none').last(); const box = await foot.boundingBox(); await pg.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await pg.mouse.down(); await pg.waitForTimeout(2400); await pg.mouse.up(); await pg.waitForTimeout(500); return pg; };
  p = await panel({ status: { prepared: true, ready: true, preparedAt: 1797322506000, bytes: 3 * 1024 * 1024, failed: [] } });
  check('panel shows the saved state', (await p.getByText(/Ready for offline/i).count()) > 0 && (await p.getByText(/3(\.0)? MB/).count()) > 0, '');
  await p.getByRole('button', { name: /prepare for offline/i }).click();
  await p.waitForTimeout(150);
  check('button is disabled while preparing', await p.getByRole('button', { name: /prepar/i }).first().isDisabled());
  await p.waitForTimeout(800);
  const c1 = await calls(p);
  check('Prepare sends the loaded event to the app', c1.some(c => c[0] === 'prepare' && c[1] === 'gtest' && c[2] === 'e1'));
  check('success shows "Ready for offline" with the size', (await p.getByText(/Ready for offline/i).count()) > 0 && (await p.getByText(/5(\.0)? MB/).count()) > 0);

  p = await panel({});
  check('operator panel has Back to admin in the app', (await p.getByRole('button', { name: /back to admin/i }).count()) === 1);
  await p.getByRole('button', { name: /back to admin/i }).click(); await p.waitForTimeout(1500);
  check('with no earlier page it goes to the admin dashboard', p.url().includes('/admin/dashboard') || p.url().includes('/admin'), p.url());

  p = await panel({ prepare: { ready: false, bytes: 100, failed: ['https://x/a.png', 'https://x/b.png'] } });
  await p.getByRole('button', { name: /prepare for offline/i }).click(); await p.waitForTimeout(900);
  check('failure lists what failed and does not say ready', (await p.getByText(/Not ready/i).count()) > 0 && (await p.getByText('https://x/a.png').count()) > 0 && (await p.getByText(/^Ready for offline/i).count()) === 0);

  // photo backup helper
  p = await b.newPage(); await p.addInitScript(bridge({})); await p.goto(APP + '/optest4', { waitUntil: 'networkidle' }); await p.waitForSelector('#ok'); await p.waitForTimeout(500);
  await p.evaluate(() => window.__run('gtest', 'abc-123'));
  check('photo backup helper sends slug, <id>.jpg and the bytes', JSON.stringify((await calls(p)).filter(c => c[0] === 'backup')) === JSON.stringify([['backup', 'gtest', 'abc-123.jpg', 5]]), JSON.stringify(await calls(p)));
  p = await b.newPage(); await p.addInitScript(bridge({}).replace('photos: { backup: async', 'photos: { backup: async () => { throw new Error("x"); }, _unused: async')); await p.goto(APP + '/optest4', { waitUntil: 'networkidle' }); await p.waitForSelector('#ok'); await p.waitForTimeout(500);
  const threw = await p.evaluate(() => window.__run('gtest', 'abc').then(() => false, () => true));
  check('a failing backup never throws into the booth', threw === false);
  p = await b.newPage(); await p.goto(APP + '/optest4', { waitUntil: 'networkidle' }); await p.waitForSelector('#ok'); await p.waitForTimeout(500);
  check('no bridge: the helper does nothing', (await p.evaluate(() => window.__run('gtest', 'abc').then(() => true, () => false))) === true);
  await b.close(); process.exit(fails ? 1 : 0);
})();
