const $ = id => document.getElementById(id);
function add(parent, tag, text, cls = '') {
  const item = document.createElement(tag);
  item.textContent = text;
  item.className = cls;
  parent.append(item);
  return item;
}
function row(parent, name, value) {
  add(parent, 'dt', name);
  add(parent, 'dd', value);
}
let state;
const cell = ref => ref.sheet + ' · ' + ref.cell + ' · v' + ref.version;
const put = (id, text) => { $(id).textContent = text; };
const stageIndex = {compare:0, owner:0, held:0, ready:1, review:2, approved:3, released:4, rejected:2, stale:0};

function describeProof({row, proof}, release) {
  switch (proof.reason) {
    case 'match': return proof.exact
      ? ['Exact transfer verified', 'The intake cites ' + cell(row.reference) + '. Wording and contributing order IDs match.']
      : ['Formatting change only', 'Only the preview wraps at a line break. Submission keeps the original text and version.'];
    case 'store': return ['Withheld · Store is outside the released scope',
      'The pilot stopped before execution (' + evidence.checks.store + '). No numeric result is available.'];
    case 'pending': return ['Candidate rejected · Unsupported status',
      'Orders v2 adds o7 with status “pending”. Source validation returned ' + evidence.checks.pending +
      ' for the entire candidate. No rows were silently dropped.'];
    case 'conflict': return ['Unresolved · Conflicting guidance',
      'Product guide · Exceptions!B3 · v1 says “' + row.conflict +
      '” The source excludes them. The owner must clarify the rule.'];
    case 'amendment': return ['Rejected amendment · v3', 'The submitted wording contradicts the source. The last release stays at v2.'];
    case 'scope': return ['Withheld · Unsupported scope', 'The selection or rule does not match the pinned metric.'];
    default: {
      const issues = [];
      if (!proof.referenceOK) issues.push('Source cell or version differs.');
      if (!proof.exact && !proof.layout) issues.push('The wording changed.');
      if (!proof.idsOK) issues.push('Contributing IDs differ.');
      if (row.population === 'placed') issues.push('Placement month drops o2 and includes cancelled o6.');
      return ['Verification failed' + (proof.ids.length === release.ids.length ? ' · Same total' : ''), issues.join(' ')];
    }
  }
}

function renderComparison() {
  const {row, proof, source} = state.intake;
  const release = evidence.releases[['changed','rejected'].includes(state.example) ? 1 : 0];
  const channel = row.channel === 'store' ? 'Store' : 'Online';
  put('question', 'How many ' + channel + ' × Postpaid orders were completed in September 2026?');
  put('source-cell', cell(source.reference));
  put('target-cell', cell(row));
  put('source-text', source.text);
  put('target-text', row.text);
  function result(side, ids, status, label) {
    put(side + '-count', ids ? ids.length : status);
    $(side + '-count').classList.toggle('long', !ids);
    put(side + '-unit', ids ? label : '');
    put(side + '-ids', ids ? 'IDs   ' + ids.join('  ·  ') : 'No IDs returned');
  }
  const store = proof.reason === 'store';
  result('source', store ? null : release.ids, 'Withheld', proof.reason === 'pending' ? 'completed orders · valid v1' : 'completed orders');
  result('target', proof.ids, ({pending: 'Rejected', amendment: 'Rejected', conflict: 'Unresolved'})[proof.reason] || 'Withheld',
    row.population === 'placed' ? 'orders placed' : 'completed orders');
  const [outcome, reason] = describeProof(state.intake, release);
  put('outcome', outcome);
  put('reason', reason);
  $('verdict').classList.toggle('blocked', !proof.mark);

  const orders = $('orders');
  orders.hidden = !proof.ids;
  orders.open = row.population === 'placed';
  const body = $('order-rows');
  body.replaceChildren();
  if (proof.ids) {
    put('date-note', 'The example adds placement dates to illustrate a different rule. Order o2 was placed in August and completed in September.');
    for (const order of release.orders.filter(o => o.channel === row.channel &&
        o.product === row.product && o.period === row.period)) {
      const tr = add(body, 'tr', '');
      for (const value of [order.order, order.status, placedPeriod(order) === '2026-08' ? 'Aug' : 'Sep',
        release.ids.includes(order.order) ? 'Yes' : 'No', proof.ids.includes(order.order) ? 'Yes' : 'No']) {
        add(tr, 'td', value);
      }
    }
  }
}
function showPins() {
  const {example, intake} = state;
  const {source, records} = intake;
  const ordersVersion = example === 'pending' ? 'v2 candidate' : ['changed','rejected'].includes(example) ? 'v2' : 'v1';
  $('context').textContent = example === 'changed'
    ? 'New order o7 invalidates v1. Only the order source and metric reopen. Seven approvals carry forward.' : '';
  $('sources').replaceChildren();
  row($('sources'),'Owner',source.owner);
  row($('sources'),'Policy',source.reference.policy);
  row($('sources'),'Intake cites',cell(intake.row.reference));
  row($('sources'),'Metric',intake.row.id);
  row($('sources'),'Source',source.orders + ' · orders.json · ' + ordersVersion);
  row($('sources'),'SHA-256',intake.orders);
  row($('sources'),'Use','Rehearse the released synthetic count only');
  const inventory = $('inventory');
  inventory.replaceChildren();
  if (records.length) {
    add(inventory,'strong','Review set · ' + records.length + (records.length === 1 ? ' record' : ' records'));
    for (const pin of records) {
      const d = add(inventory,'details','');
      add(d,'summary',pin.id + ' · v' + pin.version);
      add(d,'p',pin.hash,'mono');
    }
  }
  if (example === 'changed') {
    const retained = evidence.releases[0].reviews.filter(old => !records.some(r => r.id === old.id));
    add(inventory,'strong','Unchanged · ' + retained.length);
    add(inventory,'p',retained.map(r => r.id + '@' + r.version).join(', '),'mono');
  }
  add(inventory,'p','Internal model · Data, Metric, Taxonomy, Ontology, Interpretation and Consumption, plus Shared knowledge.','note');
}

function renderResults() {
  const {uses, denied, intake} = state;
  $('delivery').hidden = !uses.length;
  $('consumers').replaceChildren();
  for (const use of uses) {
    const slot = add($('consumers'),'div','');
    add(slot,'strong',roleNames[use.actor] + ' · v' + use.version);
    add(slot,'p',use.value + ' completed orders','count');
    add(slot,'p','Bundle ' + use.bundle.slice(0,14) + '…','mono');
  }
  if (denied) add($('consumers'),'div','Chatbot · Access revoked','warning');
  $('delivery-note').textContent = uses.length ? 'Contributing orders · ' + evidence.releases[intake.version - 1].ids.join(', ') +
      (uses.length === 2 ? ' · Independent checks, identical bundle.' : '') : '';
  const stats = measurements(state);
  const grid = $('stats');
  grid.replaceChildren();
  const duration = ms => ms === null ? '—' : (ms < 1000 ? Math.round(ms) + ' ms' : (ms / 1000).toFixed(1) + ' s');
  for (const [name,value] of [
    ['To trusted replay',duration(stats.to_replay_ms)],['Council elapsed',duration(stats.council_elapsed_ms)],
    ['Council decisions',stats.reviewer_decisions],['Records reviewed',stats.records_reviewed],
    ['Clarification rounds',stats.clarification_rounds],['Chatbot remappings',stats.consumer_two_remappings ?? '—']
  ]) row(add(grid,'div',''),name,value);
  grid.dataset.result = JSON.stringify(stats);
}

function renderActions() {
  const {stage,example,uses,intake,denied} = state;
  const actions = $('buttons');
  const extra = $('challenge');
  actions.replaceChildren();
  extra.replaceChildren();
  function button(text, action, probe = false, actor, version, target, access = true) {
    const btn = add(probe ? extra : actions,'button',text);
    if (!probe && actions.firstChild === btn) btn.className = 'primary';
    btn.onclick = () => {
      state = step(state,evidence,action,actor,performance.now(),version,target,access);
      render();
      $('role').focus({preventScroll:true});
    };
    return btn;
  }
  function prompt(label, text) {
    $('role').textContent = label;
    $('task').textContent = text;
  }
  const v = 'v' + intake.version;
  if (stage === 'compare') {
    const proof = intake.proof;
    if (example === 'rejected') {
      prompt('Council reviewer','Review the submitted amendment against the original rule. Only rejection is available.');
      button('Reject v3','reject');
    } else if (example === 'store' || example === 'pending') {
      prompt(example === 'store' ? 'Store withheld' : 'Candidate rejected',
        example === 'store' ? 'This member is outside the released scope. No count was computed.' :
          'An unsupported status blocks the entire candidate before counting.');
    } else {
      prompt('Intake reviewer',proof.mark ? 'Compare the wording, cell and order IDs. Flag ambiguity for the product owner.' :
        'The evidence fails verification. Flag the issue before any council review.');
      for (const [action,label] of [['exact','Exact copy'],['format','Formatting only'],['unresolved','Unresolved']]) {
        const btn = button(label,action);
        btn.disabled = action !== 'unresolved' && action !== proof.mark;
        btn.className = action === (proof.mark || 'unresolved') ? 'primary' : '';
      }
    }
    if (example === 'changed') button('Try cached v1','cached',true);
  } else if (stage === 'owner') {
    prompt('Owner clarification',example === 'conflict' ? 'Does this report exclude cancelled orders?' :
      example === 'mutation' ? 'Should this report use completion month or placement month?' :
        'Which part of the definition needs clarification?');
    button('Flag for owner clarification','clarify');
  } else if (stage === 'ready') {
    prompt('Product owner','Submit the original wording, source IDs and versions in one intake.');
    button('Submit for review','submit');
  } else if (stage === 'review') {
    prompt('Council reviewer','Check the quoted text and ' + intake.records.length + ' record versions. Only this set can proceed.');
    button('Approve ' + v,'approve');
    button('Reject ' + v,'reject');
    button('Try self-approval','approve',true,'owner');
    button('Try a different hash','approve',true,'checker',intake.version,'different');
    button('Try early release','release',true);
  } else if (stage === 'approved') {
    prompt('Release owner','The council approved ' + v + '. Consumers must wait until this exact version is released.');
    button('Release ' + v,'release');
    button('Try release as reviewer','release',true,'checker');
    button('Try a different version','release',true,'publisher',intake.version+1);
    button('Try use before release','agent',true);
  } else if (stage === 'released') {
    if (denied) {
      prompt('Access revoked','Test both paths after revoking the chatbot’s source grant. The agent retains its own grant.');
      button('Retry cached result','cached');
      button('Request fresh result','fresh');
      button('Recheck agent','agent',true);
    } else if (!uses.length) {
      prompt('Report agent','Check context and source access for the first consumer.');
      button('Replay report','agent');
      button('Try without source access','agent',true,undefined,undefined,undefined,false);
    } else if (uses.length === 1) {
      prompt('Chatbot','Reuse the same approved version. The chatbot must pass its own access checks.');
      button('Reuse as chatbot','chatbot');
      button('Try without source access','chatbot',true,undefined,undefined,undefined,false);
    } else {
      prompt('Version reused','Both consumers used the same release. Revoke only the chatbot’s source access to test cached retrieval.');
      button('Revoke chatbot access','revoke');
    }
  } else {
    prompt(({held:'Awaiting clarification',rejected:'Version rejected',
      stale:'Review expired'})[stage], 'This path stops here. Reset or choose another case.');
  }
}

function render() {
  const {stage,events,uses} = state;
  const list = $('progress');
  list.replaceChildren();
  const point = state.example === 'rejected' ? 2 : stage === 'released' && uses.length ? 5 : stageIndex[stage];
  ['Verify','Submit','Council','Release','Replay','Reuse'].forEach((text,i) => {
    const done = (i < point || state.uses.length === 2) && state.example !== 'rejected';
    const item = add(list,'li','',done ? 'done' : i === point ? 'current' : '');
    if (!done && i === point) item.setAttribute('aria-current','step');
    add(item,'b',done ? '✓' : i+1);
    add(item,'span',text);
  });
  $('stage').textContent = 'Simulated role · ' + (point + 1) + ' of 6';
  renderActions();
  renderResults();
  const last = events.at(-1);
  const message = $('message');
  message.replaceChildren();
  message.hidden = !last;
  if (last) {
    message.className = ['Verified','Allowed','Approved','Released','Submitted'].includes(last.outcome) ? 'ok' : 'warning';
    add(message,'strong',last.outcome);
    add(message,'p',last.detail);
  }
  $('trail').replaceChildren();
  $('trail-heading').textContent = 'Decision history · ' + events.length;
  if (!events.length) add($('trail'),'li','No actions yet.','note');
  for (const ev of events.slice().reverse()) {
    const li = add($('trail'),'li','');
    const action = {agent:'replay',chatbot:'reuse',format:'formatting only',exact:'exact copy'}[ev.action] || ev.action;
    add(li,'strong',roleNames[ev.actor] + ' · ' + action);
    add(li,'span',ev.outcome);
  }
}
function reset() {
  state = begin(evidence,$('example').value);
  $('pins').open = false;
  renderComparison();
  showPins();
  render();
}
$('example').onchange = $('reset').onclick = reset;
reset();
