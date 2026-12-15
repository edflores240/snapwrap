// Browser check for PrintPreview with a fake slow desktop bridge (double taps, copies, instant print counted).
// Run: copy desktop-print-preview.page.tsx.txt to app/optest3/page.tsx, start 'next dev -p 3988', run this with PLAYWRIGHT_PATH set, then delete the page.
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright');
let fails = 0; const check = (n, ok, x = '') => { if (!ok) fails++; console.log(ok ? 'PASS' : 'FAIL', n, x); };
const init = `window.__printed = []; window.__jobs = []; window.snapwrapDesktop = { app:{version:'1'}, printers:{list: async()=>[]}, settings:{get: async()=>({printer:null,kiosk:true,hasExitPin:false}), set: async()=>({})},
 print: (job) => { window.__jobs.push(job); return new Promise(r => setTimeout(() => r({ok:true}), 1200)); } };`;
(async () => {
  const b = await chromium.launch();
  // manual: triple tap
  let p = await b.newPage({ viewport: { width: 390, height: 844 } }); await p.addInitScript(init);
  await p.goto('http://localhost:3988/optest3?left=10', { waitUntil: 'networkidle' });
  const btn = p.getByRole('button', { name: /^Print$/ }); await btn.waitFor();
  await p.getByLabel('More copies').click(); await p.getByLabel('More copies').click();
  await btn.click(); await btn.click({ force: true, timeout: 500 }).catch(() => {}); await btn.click({ force: true, timeout: 500 }).catch(() => {});
  await p.waitForTimeout(2000);
  const jobs = await p.evaluate(() => window.__jobs), printed = await p.evaluate(() => window.__printed);
  check('triple tap sends one job', jobs.length === 1, 'jobs=' + jobs.length);
  check('the job asks for 3 copies once, not 3 images', jobs[0] && jobs[0].copies === 3 && (jobs[0].html.match(/class="page"/g) || []).length === 1, jobs[0] && JSON.stringify([jobs[0].copies, (jobs[0].html.match(/class="page"/g) || []).length]));
  check('the 3 copies are counted once', JSON.stringify(printed) === '[3]', JSON.stringify(printed));
  // instant: close before the job finishes still counts
  p = await b.newPage({ viewport: { width: 390, height: 844 } }); await p.addInitScript(init);
  await p.goto('http://localhost:3988/optest3?instant=1&left=5', { waitUntil: 'networkidle' });
  await p.waitForFunction(() => window.__jobs.length === 1); await p.getByRole('button', { name: 'Close' }).click();
  await p.waitForTimeout(2000);
  check('instant print is counted even if the guest closes the screen first', JSON.stringify(await p.evaluate(() => window.__printed)) === '[1]', JSON.stringify(await p.evaluate(() => window.__printed)));
  // browser (no bridge) still repeats pages and opens the frame
  p = await b.newPage(); await p.addInitScript(`window.__printed=[]; window.print=()=>{}`);
  await p.goto('http://localhost:3988/optest3?left=10', { waitUntil: 'networkidle' });
  await p.getByLabel('More copies').click(); await p.getByRole('button', { name: /^Print$/ }).click(); await p.waitForTimeout(500);
  const pages = await p.evaluate(() => { const f = document.querySelector('iframe'); return f ? (f.contentDocument.body.innerHTML.match(/class="page"/g) || []).length : -1; });
  check('browser path still prints the sheet once per copy', pages === 2, 'pages=' + pages);
  await b.close(); process.exit(fails ? 1 : 0);
})();
