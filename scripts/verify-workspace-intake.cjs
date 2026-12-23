// Validate the assembled workspace link, isolated tab and standalone file.
const assert = require('node:assert/strict');
const {resolve} = require('node:path');
const {pathToFileURL} = require('node:url');

const name = 'context-rehearsal.html';
const offline = pathToFileURL(resolve('_site', name)).href;
async function verify(browser, base, out, width) {
  const ctx = await browser.newContext({viewport:{width,height:940},isMobile:width<600,hasTouch:width<600});
  ctx.setDefaultTimeout(6000);
  const errors = [], external = [];
  ctx.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  ctx.on('weberror', e => errors.push(e.error().message));
  await ctx.route('**/*', route => {
    const req = route.request(), url = req.url();
    if (req.method() === 'GET' && (url === offline || url.startsWith(base) || url === new URL('/favicon.ico',base).href))
      return route.continue();
    external.push(url);
    return route.abort();
  });
  const home = await ctx.newPage();
  await home.goto(base);
  await home.locator('#spec-definition').waitFor();
  const draft = home.locator('#record-name');
  await draft.fill('Unsaved synthetic draft');
  const opened = ctx.waitForEvent('page');
  await home.getByRole('link',{name:/Context rehearsal/}).click();
  const page = await opened;
  await page.waitForURL(base + name);
  const select = name => page.selectOption('#example',name);
  const stats = () => page.evaluate(() => JSON.parse(document.querySelector('#stats').dataset.result));
  const capture = name => page.screenshot({path:resolve(out,name + '-' + width + '.png'),fullPage:true});
  const click = async (label, outcome) => {
    await page.getByRole('button',{name:label,exact:true}).click();
    assert.equal(await page.textContent('#message strong'), outcome, label);
  };
  const text = id => page.textContent('#' + id);
  const noOverflow = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  assert(await noOverflow());
  assert.equal(await text('source-text'),'Count completed orders. Exclude cancelled orders.');
  assert.equal(await text('source-text'),await text('target-text'));
  assert.match(await text('source-cell'), /Metrics!C7 · v1/);
  assert.match(await text('target-cell'), /Metric!D4 · v1/);
  assert.equal(await text('source-ids'),await text('target-ids'));
  assert.match(await text('sources'),/POLICY_COMPLETED_ONLY/);
  await capture('compare');
  await click('Exact copy','Verified');
  await click('Submit for review','Submitted');
  for (const probe of ['Try self-approval','Try a different hash','Try early release']) await click(probe,'Blocked');
  await click('Approve v1','Approved');
  for (const probe of ['Try release as reviewer','Try a different version','Try use before release']) await click(probe,'Blocked');
  assert(await page.isHidden('#delivery'));
  await page.click('#reset');
  async function release(v) {
    await click('Exact copy','Verified');
    await click('Submit for review','Submitted');
    await click('Approve v'+v,'Approved');
    await click('Release v'+v,'Released');
  }
  const counts = () => page.locator('#consumers .count').allTextContents();
  async function reuse(v, name) {
    await release(v);
    await click('Replay report','Allowed');
    await click('Try without source access','Withheld');
    assert.deepEqual(await counts(), [(v+1)+' completed orders']);
    await click('Reuse as chatbot','Allowed');
    const result = await stats();
    assert(result.council_elapsed_ms > 0 && result.to_replay_ms >= result.council_elapsed_ms);
    assert.deepEqual([result.records_reviewed,result.reviewer_decisions,result.clarification_rounds,result.consumer_two_remappings],
      [v === 1 ? 9 : 2,1,0,0]);
    assert.deepEqual(await counts(), Array(2).fill((v+1) + ' completed orders'));
    assert.deepEqual(await page.locator('#consumers strong').allTextContents(),['Agent · v'+v,'Chatbot · v'+v]);
    const bundles = await page.locator('#consumers .mono').allTextContents();
    assert(bundles.length === 2 && bundles[0] && bundles[0] === bundles[1]);
    assert.match(await page.textContent('#delivery-note'), v === 1 ? /o1, o2 ·/ : /o1, o2, o7 ·/);
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await capture(name);
    return result;
  }
  const allowed = await reuse(1,'allowed');
  await click('Revoke chatbot access','Revoked');
  for (const attempt of ['Retry cached result','Request fresh result']) {
    await click(attempt,'Withheld');
    assert.match(await page.textContent('#message'), /access_denied/);
    assert.deepEqual(await counts(), ['2 completed orders']);
    assert.deepEqual(await page.locator('#consumers strong').allTextContents(), ['Agent · v1']);
  }
  await capture('revoked');
  await click('Recheck agent','Allowed');
  await select('changed');
  await click('Try cached v1','Withheld');
  assert.match(await page.textContent('#inventory'), /Unchanged · 7/);
  const changed = await reuse(2,'changed');
  await select('mutation');
  assert.equal(await text('source-count'),'2');
  assert.equal(await text('target-count'),'2');
  assert.match(await text('source-ids'),/o1.*o2/);
  assert.match(await text('target-ids'),/o1.*o6/);
  assert.match(await text('outcome'),/Verification failed/);
  assert(await page.getByRole('button',{name:'Exact copy'}).isDisabled());
  assert(await page.getByRole('button',{name:'Formatting only'}).isDisabled());
  assert(await noOverflow());
  await capture('mutation');
  await click('Unresolved','Unresolved');
  await click('Flag for owner clarification','Unresolved');
  assert.equal(await page.locator('#buttons button').count(),0);
  await select('layout');
  assert.equal(await text('target-text'),(await text('source-text')).replace('. ','.\n'));
  await click('Formatting only','Verified');
  await click('Submit for review','Submitted');
  await click('Reject v1','Rejected');
  await select('store');
  assert.equal(await text('source-count'),'Withheld');
  assert.equal(await text('target-count'),'Withheld');
  assert.deepEqual(await counts(),[]);
  assert.equal(await page.locator('#buttons button').count(),0);
  const store = await stats();
  assert.equal(store.to_replay_ms,null);
  await capture('store');
  await select('rejected');
  await click('Reject v3','Rejected');
  assert.match(await text('message'), /Publication blocked/);
  const rejected = await stats();
  assert.equal(rejected.to_replay_ms,null);
  await capture('rejected');
  await select('pending');
  assert.equal(await text('target-count'),'Rejected');
  assert.match(await text('reason'), /invalid_source/);
  assert.equal(await page.locator('#buttons button').count(),0);
  const pending = await stats();
  assert.equal(pending.to_replay_ms,null);
  await capture('pending');
  await select('conflict');
  assert.match(await text('reason'), /Exceptions!B3/);
  await click('Unresolved','Unresolved');
  await click('Flag for owner clarification','Unresolved');
  const conflict = await stats();
  assert.equal(conflict.clarification_rounds, 1);
  assert.equal(conflict.to_replay_ms, null);
  await capture('conflict');
  assert.equal(await draft.inputValue(), 'Unsaved synthetic draft');
  assert.equal(await home.evaluate(() => localStorage.length), 0);
  await ctx.setOffline(true);
  await page.goto(offline);
  await release(1);
  await click('Replay report','Allowed');
  await click('Reuse as chatbot','Allowed');
  assert.deepEqual(await counts(), ['2 completed orders', '2 completed orders']);
  await click('Revoke chatbot access','Revoked');
  await click('Retry cached result','Withheld');
  assert.deepEqual(await counts(), ['2 completed orders']);
  await ctx.close();
  assert.deepEqual(errors, []);
  assert.deepEqual(external, []);
  return {width,allowed,changed,store_withheld:store,amendment_rejected:rejected,pending_rejected:pending,
    conflict_unresolved:conflict,revoked_cached_and_fresh:true,agent_retained:true,
    draft_preserved:true,offline:true,console_errors:errors,external_requests:external};
}

module.exports = async function verifyIntake(browser, base, output) {
  const results = [];
  for (const width of [1360,390,320]) results.push(await verify(browser,base,output,width));
  return {timing:'automated synthetic clicks', results};
};
