const {domains, runs} = JSON.parse(document.querySelector('#captured').content.textContent);
const caller = document.querySelector('#caller');
const pair = document.querySelector('#pair');
const cards = document.querySelector('#domain-cards');
const comparison = document.querySelector('#comparison');
const money = new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0});
function add(parent, tag, text, className) {
  const node = document.createElement(tag);
  node.textContent = text;
  if (className) node.className = className;
  parent.append(node);
  return node;
}
caller.add(new Option('Enterprise coordinator','executive'));
for (const [id,domain] of Object.entries(domains)) caller.add(new Option(domain.name + ' specialist',id));
for (const key of Object.keys(runs.executive.comparisons)) {
  const [left,right] = key.split('/');
  pair.add(new Option(domains[left].name + ' and ' + domains[right].name,key));
}
pair.value = 'sales/customer_service';
function compare() {
  comparison.replaceChildren();
  const run = runs[caller.value];
  const outcome = run.comparisons[pair.value];
  const labels = {restricted:'Access restricted', unsupported:'Comparison unsupported', unavailable:'Evidence unavailable'};
  add(comparison,'strong',outcome.status === 'comparable' ? money.format(outcome.difference) : labels[outcome.status]);
  add(comparison,'p',outcome.text);
  if (outcome.status === 'comparable') {
    for (const id of pair.value.split('/')) add(comparison,'a',domains[id].name + ' source ↗').href = run.records[id].source;
  }
}
function render() {
  cards.replaceChildren();
  let count = 0;
  for (const [id, row] of Object.entries(runs[caller.value].records)) {
    const card = add(cards,'article','','domain-card');
    add(card,'p',domains[id].type,'eyebrow');
    add(card,'h3',domains[id].name);
    if (row.status !== 'returned') {
      add(card,'p',row.status === 'withheld' ? 'Access restricted' : 'Evidence unavailable');
      continue;
    }
    count++;
    add(card,'p',row.summary);
    const data = row.data;
    add(card,'strong',data.unit === 'USD/year' ? money.format(data.value) : data.value + '%','domain-value');
    add(card,'p',data.geography + ' · ' + data.period,'scope');
    const detail = add(card,'details','');
    add(detail,'summary','Population, source and caveat');
    add(detail,'p',data.population);
    add(detail,'p',row.limit);
    add(detail,'a',data.publisher + ' ↗').href = row.source;
    add(detail,'p',row.requested + ' · v' + row.version);
  }
  document.querySelector('#coverage').textContent = count + ' of ' + Object.keys(domains).length + ' domains visible';
  compare();
}
caller.addEventListener('change',render);
pair.addEventListener('change',compare);
render();
