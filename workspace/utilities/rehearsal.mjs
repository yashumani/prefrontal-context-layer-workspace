import {retailPrice, sectors, sources, stateTotal} from './oregon-2024.mjs';
const get = id => document.getElementById(id);
const number = new Intl.NumberFormat('en-US');
for (const {sector} of sectors) get('sector').add(new Option(sector, sector));
function render() {
  const result = retailPrice(get('sector').value, get('geography').value);
  const allowed = result.status === 'reported';
  get('inputs').hidden = !allowed;
  get('answer').textContent = allowed ? result.centsPerKWh.toFixed(2) + '¢/kWh' : 'County price unavailable';
  get('explanation').textContent = allowed
    ? 'Oregon · 2024 · ' + get('sector').value + '. EIA published ' + result.publishedCents.toFixed(2) + '¢/kWh for this selection.'
    : result.reason;
  get('sales').textContent = allowed ? number.format(result.salesMWh) + ' MWh' : '';
  get('revenue').textContent = allowed ? '$' + number.format(result.revenueThousandUSD * 1000) : '';
  get('customers').textContent = allowed ? number.format(result.customers) : '';
}
for (const id of ['sector','geography']) get(id).addEventListener('change', render);
for (const row of [...sectors, {sector:'Published total', ...stateTotal}]) {
  const tr = get('records').insertRow();
  for (const value of [row.sector,number.format(row.customers),number.format(row.salesMWh),number.format(row.revenueThousandUSD),row.publishedCents.toFixed(2)]) tr.insertCell().textContent = value;
}
for (const [key, label] of [['customers','1 · Customers'],['sales','2 · Sales'],['revenue','3 · Revenue'],['price','4 · Price']]) {
  const a = document.createElement('a');
  a.href = sources[key]; a.textContent = label;
  if (get('citations').childNodes.length) get('citations').append(' / ');
  get('citations').append(a);
}
render();
