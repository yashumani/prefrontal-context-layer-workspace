// Fixed synthetic comparisons. Only this single line break counts as formatting.
// It affects the preview. The source text stays pinned verbatim for submission.
export function preview(row, name, rejected) {
  switch (name) {
    case 'allowed': return row;
    case 'changed': return {...row, version: 2};
    case 'layout': return {...row, text: row.text.replace('. ', '.\n')};
    case 'mutation': return {...row, population: 'placed',
      text: 'Count orders placed in the month. Include cancelled orders.'};
    case 'store': return {...row, channel: 'store'};
    case 'pending': return {...row, candidate: true};
    case 'conflict': return {...row, conflict: 'Include cancelled orders.'};
    case 'rejected': return {...row, version: rejected.version, amendment: rejected.narrative,
      text: rejected.narrative};
    default: throw new Error('Unknown synthetic rehearsal');
  }
}

// Only the deliberately faulty intake uses order placement month. In this
// example o2 was placed in August and completed in September. The native facts
// are unchanged. This extra date is illustrative and never sent to the adapter.
export function placedPeriod(row) {
  return row.order === 'o2' ? '2026-08' : row.period;
}

// Compare the browser selection with the reviewed native records. The source
// update carries seven v1 approvals forward and replaces exactly two records.
function pinsMatch({source, policy, releases}, revision) {
  const ref = source.reference;
  if (source.text !== policy.text || ref.policy !== policy.id || ref.cell !== policy.cell ||
      ref.sheet !== policy.sheet || ref.version !== policy.version) return false;
  const pins = source.pins;
  const base = releases[0], update = releases[1];
  const match = (release, expected) => release.reviews.length === expected.length &&
    expected.every(({id,version}) => release.reviews.some(item =>
      item.id === id && item.version === version && /^[0-9a-f]{64}$/.test(item.hash)));
  if (base.revision !== 1 || !match(base,pins)) return false;
  if (revision === 1) return true;
  return revision === 2 && update?.revision === 2 && update.source_sha256 !== base.source_sha256 &&
    match(update,[{id:source.id,version:2},{id:source.orders,version:2}]);
}

export function compare(fixture, evidence, row) {
  const {source} = fixture;
  const hold = reason => ({reason, mark: null, ids: null});
  if (row.channel === 'store') return hold('store');
  if (row.candidate) return hold('pending');
  if (row.amendment) return hold('amendment');
  if (row.conflict) return hold('conflict');
  if (!pinsMatch(fixture,evidence.revision)) return hold('scope');
  if (evidence.orders.some(order => !['completed','cancelled'].includes(order.status))) return hold('pending');
  const referenceOK = ['sheet', 'cell', 'version', 'policy'].every(k =>
    row.reference?.[k] === source.reference[k]);
  const scopeOK = ['id', 'product', 'period', 'channel'].every(k => row[k] === source[k]);
  if (row.version !== evidence.revision || !scopeOK || !['placed', 'completed'].includes(row.population)) return hold('scope');
  const ids = evidence.orders.filter(order =>
    order.channel === row.channel && order.product === row.product &&
    (row.population === 'placed' ? placedPeriod(order) === row.period
      : order.period === row.period && order.status === 'completed')
  ).map(order => order.order).sort();
  const idsOK = ids.length === evidence.ids.length && ids.every((id, i) => id === evidence.ids[i]);
  const exact = row.text === source.text;
  const layout = row.text === source.text.replace('. ', '.\n');
  const eligible = referenceOK && idsOK && row.population === 'completed' && (exact || layout);
  return {ids, idsOK, referenceOK, exact, layout, reason: eligible ? 'match' : 'different',
    mark: eligible ? (exact ? 'exact' : 'format') : null};
}
