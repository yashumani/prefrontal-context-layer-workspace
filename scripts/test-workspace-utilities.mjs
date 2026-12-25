import assert from 'node:assert/strict';
import {retailPrice, sectors, stateTotal} from '../workspace/utilities/oregon-2024.mjs';
for (const row of sectors) {
  const result = retailPrice(row.sector, 'State');
  assert.equal(result.centsPerKWh.toFixed(2), row.publishedCents.toFixed(2));
  const county = retailPrice(row.sector, 'County');
  assert.equal(county.status, 'withheld');
  assert.equal(Object.hasOwn(county, 'centsPerKWh'), false);
}
const total = retailPrice('All sectors', 'State');
for (const key of ['salesMWh','revenueThousandUSD','customers']) assert.equal(total[key], stateTotal[key]);
assert.equal(total.centsPerKWh.toFixed(2), '11.11');
assert.equal(retailPrice('Residential','State').centsPerKWh.toFixed(2), '14.70');
assert.equal(retailPrice('Other','State').status, 'withheld');
assert.equal(retailPrice('All sectors','Unknown').status, 'withheld');
