// Example authoring records for a fixed public snapshot. Review notes are simulated.
import {createWorkspace, prepareRecord, addRecords, attestRecord} from '../core.mjs';
import {sources} from './oregon-2024.mjs';

export async function createDemo() {
  let state = createWorkspace('Oregon electricity · 2024', 'demo');
  async function add(kind, id, name, spec, extra = {}) {
    const fields = {id, name, spec, owner:'Utilities demo', classification:'internal', aliases:[],
      description:name + ' in the 2024 Oregon electricity example.',
      narrative:'U.S. EIA, 2024 Oregon row. Source: ' + sources.price,
      valid_from:'2024-01-01T00:00:00Z', valid_until:null, ...extra};
    const {record, submission} = await prepareRecord(state, kind, fields);
    state = await addRecords(state, [record], {submissions:[submission]});
  }
  await add('term','TERM_RETAIL_SALE','Retail electricity sale',{definition:'Electricity sold to an end-use customer.',related_terms:[]});
  await add('document','DOC_EIA_TABLES','EIA retail electricity tables',{media_type:'text/plain',summary:'Oregon row, 2024. Sales are in MWh and revenue in thousands of dollars.',related:['TERM_RETAIL_SALE']},{narrative:[sources.sales,sources.revenue,sources.price].join('\n')});
  await add('event','EVENT_ANNUAL_REPORT','Annual reporting period closes',{trigger:'The calendar reporting year ends.',time_field:'year',entities:['TERM_RETAIL_SALE']});
  await add('policy','POLICY_PRICE_GRAIN','Price reporting grain',{rule:'Group by state, reporting year and customer sector. A county price requires county revenue and sales.',applies_to:['DOC_EIA_TABLES','EVENT_ANNUAL_REPORT']});
  for (const [id, name, value_type] of [['STATE','State','text'],['SECTOR','Customer sector','text'],['YEAR','Reporting year','integer']]) {
    await add('dimension',id,name,{value_type});
  }
  for (const [dimension, id, name, value] of [['STATE','STATE_OR','Oregon','OR'],['SECTOR','SECTOR_RESIDENTIAL','Residential','Residential'],['YEAR','YEAR_2024','2024',2024]]) {
    await add('member',id,name,{dimension,value,parents:[]});
  }
  await add('source','SOURCE_EIA_RETAIL','EIA retail electricity snapshot',{binding:'public.eia.oregon_2024',grain:['state','year','sector'],freshness_seconds:86400,checked_at:new Date().toISOString(),dimensions:{STATE:'state',YEAR:'year',SECTOR:'sector'}});
  await add('guidance','GUIDE_RETAIL_PRICE','Retail price guidance',{qualifiers:['Report cents per kilowatthour.'],caveats:['County sales and revenue are unavailable in this extract.']},{dependencies:[{id:'POLICY_PRICE_GRAIN',version:1},{id:'DOC_EIA_TABLES',version:1}]});
  await add('measure','M_RETAIL_PRICE','Average retail electricity price',{source:'SOURCE_EIA_RETAIL',aggregation:'average',expression:'ratio_of_total_revenue_to_total_energy_sold',required_dimensions:['STATE','YEAR'],optional_dimensions:['SECTOR'],guidance:['GUIDE_RETAIL_PRICE']});
  for (const record of state.records) state = await attestRecord(state, record.id, record.version, 'Example reviewer (simulated)');
  return state;
}
