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
      assert.deepEqual(errors, []);
    } finally { await context.close(); }
  }
  return {year:2024, state:'OR', sectorsChecked:4, countyWithheld:true, widths:[1440,390,320]};
};
