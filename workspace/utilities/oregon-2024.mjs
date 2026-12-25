// EIA Electric Sales, Revenue, and Average Price, 2024 edition.
// Each entry transcribes the Oregon row in tables 1–4; dollars are in thousands.
// Total is a separately published check and is never added to the sector rows.
export const sources = Object.freeze({
  customers: 'https://www.eia.gov/electricity/sales_revenue_price/pdf/table_1.pdf',
  sales: 'https://www.eia.gov/electricity/sales_revenue_price/pdf/table_2.pdf',
  revenue: 'https://www.eia.gov/electricity/sales_revenue_price/pdf/table_3.pdf',
  price: 'https://www.eia.gov/electricity/sales_revenue_price/pdf/table_4.pdf',
  territory: 'https://www.eia.gov/electricity/data/eia861/',
  profile: 'https://www.eia.gov/electricity/state/oregon/',
  reliability: 'https://www.eia.gov/electricity/annual/table.php?t=epa_11_02.html',
});
export const sectors = [
  {sector:'Residential', customers:1868012, salesMWh:19767745, revenueThousandUSD:2905555, publishedCents:14.70},
  {sector:'Commercial', customers:247412, salesMWh:24662444, revenueThousandUSD:2494169, publishedCents:10.11},
  {sector:'Industrial', customers:26616, salesMWh:15228350, revenueThousandUSD:1226001, publishedCents:8.05},
  {sector:'Transportation', customers:2, salesMWh:22162, revenueThousandUSD:2779, publishedCents:12.54},
];
export const stateTotal = {customers:2142042, salesMWh:59680701, revenueThousandUSD:6628504, publishedCents:11.11};

export function retailPrice(sector, geography) {
  if (geography === 'County') return {status:'withheld', reason:'Service territory identifies counties a utility serves. County sales and revenue are required to calculate a county price.'};
  if (geography !== 'State') return {status:'withheld', reason:'The published sales and revenue support state geography.'};
  const aggregate = sector === 'All sectors';
  const rows = aggregate ? sectors : sectors.filter(row => row.sector === sector);
  if (!rows.length) return {status:'withheld', reason:'This sector is outside the published selection.'};
  const sum = key => rows.reduce((total, row) => total + row[key], 0);
  const salesMWh = sum('salesMWh');
  const revenueThousandUSD = sum('revenueThousandUSD');
  if (salesMWh <= 0) return {status:'withheld', reason:'A positive sales denominator is required.'};
  return {status:'reported', customers:sum('customers'), salesMWh, revenueThousandUSD,
    centsPerKWh:100 * revenueThousandUSD / salesMWh, publishedCents:aggregate ? stateTotal.publishedCents : rows[0].publishedCents};
}
