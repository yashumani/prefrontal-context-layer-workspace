const assert = require('node:assert/strict');

module.exports = async function verifyUtilities(browser, base) {
  for (const width of [1440, 390, 320]) {
    const context = await browser.newContext({viewport:{width, height:900}});
    const home = await context.newPage();
    const errors = [];
    context.on('weberror', error => errors.push(error.error().message));
    try {
      await home.goto(base);
      await home.locator('#record-name').fill('Draft stays here');
      const opening = context.waitForEvent('page');
      await home.getByRole('link', {name:/Oregon electricity demo/}).click();
      const page = await opening;
      await page.locator('#answer').getByText('11.11¢/kWh', {exact:true}).waitFor();
      for (const [sector, expected] of Object.entries({Residential:'14.70', Commercial:'10.11', Industrial:'8.05', Transportation:'12.54'})) {
        await page.selectOption('#sector', sector);
        assert.equal(await page.textContent('#answer'), expected + '¢/kWh');
      }
      await page.selectOption('#sector', 'Residential');
      await page.selectOption('#geography', 'County');
      assert.equal(await page.textContent('#answer'), 'County price unavailable');
      assert.match(await page.textContent('#explanation'), /County sales and revenue are required/);
      assert(await page.locator('#inputs').isHidden());
      await page.selectOption('#geography', 'State');
      assert.equal(await page.textContent('#sales'), '19,767,745 MWh');
      assert.equal(await page.textContent('#revenue'), '$2,905,555,000');
      await page.locator('summary').click();
      assert.equal(await page.locator('#records tr').count(), 5);
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      assert.equal(await home.locator('#record-name').inputValue(), 'Draft stays here');
      await page.goto(base + 'domain-agents.html');
      const counts = page.locator('#counts');
      await counts.getByText('3 returned · 1 withheld', {exact:true}).waitFor();
      await page.selectOption('#scenario', 'enterprise');
      await page.getByRole('button', {name:'Run briefing'}).click();
      await counts.getByText('3 returned · 6 withheld', {exact:true}).waitFor();
      assert.equal(await page.locator('#trace li').count(), 9);
      assert.equal(await page.locator('#trace [data-status="withheld"] a').count(), 0);
      await page.selectOption('#caller', 'coordinator');
      await page.getByRole('button', {name:'Run briefing'}).click();
      await counts.getByText('9 returned · 0 withheld', {exact:true}).waitFor();
      assert.equal(await page.locator('#trace a').count(), 9);
      await page.selectOption('#scenario', 'wrong-agent');
      await page.getByRole('button', {name:'Run briefing'}).click();
      await counts.getByText('0 returned · 1 withheld', {exact:true}).waitFor();
      assert.match(await page.locator('#trace').innerText(), /belongs to a different agent/);
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.goto(base + 'board.html');
      const coverage = page.locator('#coverage');
      const results = page.locator('#answers');
      await coverage.getByText('1 of 3 answered', {exact:true}).waitFor();
      assert.match(await results.innerText(), /Missing evidence/);
      assert.match(await results.innerText(), /Unsupported breakdown/);
      await page.selectOption('#topic', 'price');
      assert.match(await results.innerText(), /11\.11¢/);
      await page.selectOption('#board-sector', 'Residential');
      assert.match(await results.innerText(), /14\.70¢/);
      await page.selectOption('#board-caller', 'retail');
      assert.match(await results.innerText(), /Access restricted/);
      assert.equal(await results.locator('a, dd').count(), 0);
      await page.selectOption('#topic', 'company');
      assert.match(await results.innerText(), /\$512M/);
      assert.equal(await results.locator('[data-status="access_restricted"]').count(), 1);
      await page.selectOption('#topic', 'identity');
      assert.equal(await results.locator('a').count(), 0);
      await page.locator('#board-question').fill("What was revenue? Who won the game?");
      await page.getByRole('button', {name:'Review question'}).click();
      assert.equal(await coverage.innerText(), '1 of 2 answered');
      await page.locator('#board-question').fill('How much was total retail revenue in Oregon in 2024?');
      await page.getByRole('button', {name:'Review question'}).click();
      assert.equal(await coverage.innerText(), '1 of 1 answered');
      await page.locator('#board-question').fill('What was revenue in Texas?');
      await page.getByRole('button', {name:'Review question'}).click();
      assert.match(await results.innerText(), /Outside supported scope/);
      assert.equal(await results.locator('a').count(), 0);
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      assert.deepEqual(errors, []);
    } finally { await context.close(); }
  }
  return {year:2024, state:'OR', sectorsChecked:4, countyWithheld:true, widths:[1440,390,320]};
};
