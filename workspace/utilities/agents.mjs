const el = id => document.getElementById(id);
const evidence = JSON.parse(el('captured').content.textContent);
const labels = evidence.domains;
for (const [id, label] of Object.entries(labels)) el('single').append(new Option(label, id));

function consult(receipt, record) {
  return new Promise(resolve => {
    const unavailable = {agent:receipt.agent, requested:record, status:'unavailable'};
    let worker;
    try { worker = new Worker(new URL('./agent-worker.mjs', import.meta.url), {type:'module'}); }
    catch { resolve(unavailable); return; }
    const timer = setTimeout(() => finish(unavailable), 5000);
    function finish(result) {
      clearTimeout(timer);
      worker.terminate();
      resolve(result);
    }
    worker.onerror = () => finish(unavailable);
    worker.onmessage = event => finish(event.data);
    worker.postMessage({type:'bind', receipt});
    worker.postMessage({type:'get', record});
  });
}

function append(parent, tag, value, style) {
  const node = document.createElement(tag);
  node.textContent = value;
  if (style) node.className = style;
  parent.append(node);
  return node;
}
function show(row) {
  const item = document.createElement('li');
  item.dataset.status = row.status;
  append(item, 'span', {returned:'Returned',withheld:'Withheld',unavailable:'Unavailable'}[row.status], 'state');
  append(item, 'h3', labels[row.agent]);
  if (row.status === 'returned') {
    append(item, 'p', row.summary);
    append(item, 'p', row.limit, 'meta');
    const link = append(item, 'a', 'EIA source ↗');
    link.href = row.source;
    append(item, 'p', row.release + ' · ' + row.requested + ' · v' + row.version, 'meta');
  } else {
    const reason = row.status === 'unavailable' ? 'The worker could not complete its call.' :
      row.reason === 'record_scope_denied' ? 'This record belongs to a different agent. The orchestrator stops this request.' :
      'This demo caller has no read grant for this organization.';
    append(item, 'p', reason);
    append(item, 'p', row.requested, 'meta');
  }
  el('trace').append(item);
}

async function run() {
  const caller = el('caller').value;
  const scenario = el('scenario').value;
  const recorded = evidence.runs[caller];
  const routes = scenario === 'wrong-agent' ? recorded['wrong-agent'] :
    (evidence.plans[scenario] || [scenario]).map(id => recorded.enterprise.find(r => r.agent === id));
  const controls = [...el('routing').elements];
  controls.forEach(control => control.disabled = true);
  el('trace').replaceChildren();
  el('counts').textContent = '';
  el('status').textContent = 'Consulting the selected agents…';
  try {
    const replies = await Promise.all(routes.map(route => {
      const scoped = recorded.enterprise.find(row => row.agent === route.agent);
      return consult(scoped, route.requested);
    }));
    replies.forEach(show);
    const returned = replies.filter(row => row.status === 'returned').length;
    const withheld = replies.filter(row => row.status === 'withheld').length;
    const unavailable = replies.length - returned - withheld;
    el('counts').textContent = returned + ' returned · ' + withheld + ' withheld' + (unavailable ? ' · ' + unavailable + ' unavailable' : '');
    el('status').textContent = returned === 0 ? 'No domain context was delivered.' :
      returned === replies.length ? 'All consulted agents contributed to this briefing.' :
      'Partial briefing. Only the returned domain context is included.';
  } finally {
    controls.forEach(control => control.disabled = false);
  }
}
el('routing').addEventListener('submit', event => { event.preventDefault(); run(); });
el('routing').addEventListener('change', () => {
  el('trace').replaceChildren();
  el('counts').textContent = '';
  el('status').textContent = 'Run the briefing for this selection.';
});
run();
