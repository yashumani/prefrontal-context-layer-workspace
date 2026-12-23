// One evidence set from source comparison through independent consumer checks.
import assert from 'node:assert/strict';
import {createFixture} from './build-intake-rehearsal.mjs';
import {begin, step, measurements} from '../workspace/intake/flow.mjs';

const fixture = await createFixture();
const [first, changed] = fixture.releases;
const act = (s, ...args) => step(s, fixture, ...args);
const run = (name, ...actions) => actions.reduce((s, action) => act(s, action), begin(fixture, name));
function blocked(s, ...args) {
  const {events, ...after} = act(s, ...args);
  const {events: previous, ...before} = s;
  assert.equal(events.length, previous.length + 1);
  assert.equal(events.at(-1).outcome, 'Blocked', args.join(' '));
  assert.deepEqual(after, before, 'A blocked action must only append an audit event');
}

assert.throws(() => begin(fixture, 'unknown'));
const switched = {...begin(fixture, 'store'), example:'allowed'};
assert.equal(act(switched, 'submit').stage, 'stale');
const initial = begin(fixture);
assert.equal(initial.intake.proof.mark,'exact');
assert.equal(initial.intake.source.text,'Count completed orders. Exclude cancelled orders.');
assert.deepEqual(initial.intake.proof.ids,['o1','o2']);
for (const action of ['submit','approve','release','agent','chatbot','format']) blocked(initial,action);
const layout = begin(fixture,'layout');
blocked(layout,'exact');
assert.equal(layout.intake.proof.mark,'format');
assert.equal(layout.intake.source.text,fixture.policy.text);
const formatted = run('layout','format','submit','approve','release','agent','chatbot');
assert.equal(formatted.intake.source.text,fixture.policy.text);
assert.equal(measurements(formatted).consumer_two_remappings,0);
const mutation = begin(fixture,'mutation');
assert.deepEqual(mutation.intake.proof.ids,['o1','o6']);
assert.equal(mutation.intake.proof.idsOK,false);
assert.equal(mutation.intake.proof.exact,false);
for (const name of ['mutation','store','pending','conflict','rejected']) {
  const s = begin(fixture,name);
  assert.equal(s.intake.proof.mark,null);
  for (const action of ['exact','format','approve','submit','release','agent','chatbot']) blocked(s,action);
  assert.equal(measurements(s).to_replay_ms,null);
}
const {reference, text} = fixture.intake;
for (const change of [
  ...[{cell:'Metrics!C8'},{version:2},{policy:'OTHER'},{sheet:'Other'}].map(delta =>
    ({reference:{...reference,...delta}})),
  {id:'OTHER'},{version:2},{product:'other'},{period:'2026-08'},{population:'placed'},
  {text:text+' '},{text:text.toLowerCase()},{text:text.replace('Exclude','Include')}
]) {
  const modified = {...fixture,intake:{...fixture.intake,...change}};
  assert.equal(begin(modified).intake.proof.mark,null);
}
for (const ids of [['o1'],['o1','o6'],['o1','o1']])
  assert.equal(begin({...fixture,releases:[{...first,ids}]}).intake.proof.mark,null);
for (const mutate of [
  f => f.releases[0].reviews = [],
  f => f.source.pins.find(pin => pin.id === 'CHANNEL_ONLINE').version++,
  f => f.releases[0].reviews.find(pin => pin.id === 'M_GROSS_ADDS').version++,
  f => f.releases[0].reviews.find(pin => pin.id === 'SOURCE_ORDERS').version++,
  f => f.policy.id = 'OTHER',
  f => f.releases[0].orders.find(r => r.order === 'o6').status = 'pending'
]) {
  const modified = structuredClone(fixture);
  mutate(modified);
  const s = begin(modified);
  assert.equal(s.intake.proof.mark,null);
  assert.equal(step(s,modified,'exact').events.at(-1).outcome,'Blocked');
}
const incomplete = structuredClone(fixture);
incomplete.releases[1].reviews.pop();
assert.equal(begin(incomplete,'changed').intake.proof.mark,null);
const ready = act(initial,'exact');
blocked(ready, 'submit', 'checker');
blocked(ready, 'toString', 'owner');
const submitted = act(ready, 'submit', 'owner', 100);
blocked(submitted, 'approve', submitted.maker);
blocked(submitted, 'approve', 'publisher');
blocked(submitted, 'approve', 'checker', 150, 2);
blocked(submitted, 'approve', 'checker', 150, 1, '0'.repeat(64));
blocked(submitted, 'release');
blocked(act(submitted, 'reject'), 'release');
const approved = act(submitted, 'approve', 'checker', 250);
blocked(approved, 'release', 'checker');
blocked(approved, 'release', 'publisher', 350, 2);
blocked(approved, 'release', 'publisher', 350, 1, '0'.repeat(64));
blocked(approved, 'agent');
const released = act(approved, 'release', 'publisher', 400);
blocked(released, 'agent', 'chatbot');
blocked(released, 'chatbot');
const used = act(released, 'agent', 'agent', 550);
assert.equal(measurements(used).consumer_two_remappings, null);
const both = act(used, 'chatbot', 'chatbot', 800);
assert.deepEqual(first.ids, ['o1', 'o2']);
assert.deepEqual(both.uses, ['agent','chatbot'].map(actor =>
  ({actor, version:1, value:2, bundle:first.consumers.agent.bundle_hash})));
assert.deepEqual(measurements(both), {to_replay_ms:450, council_elapsed_ms:150,
  reviewer_decisions:1, clarification_rounds:0, records_reviewed:9, consumer_two_remappings:0});

blocked(both, 'revoke', 'agent');
const revoked = act(both, 'revoke');
assert.deepEqual(revoked.uses, used.uses);
for (const action of ['cached','fresh','chatbot']) {
  const denied = act(revoked, action);
  assert.equal(denied.events.at(-1).outcome, 'Withheld');
  assert.match(denied.events.at(-1).detail, /access_denied/);
  assert.deepEqual(denied.uses, used.uses);
}
for (const [s,actor] of [[released,'agent'],[used,'chatbot']]) {
  const denied = act(s,actor,actor,600,1,s.original,false);
  assert.equal(denied.events.at(-1).outcome,'Withheld');
  assert.deepEqual(denied.uses,s.uses);
}
const conflict = run('conflict','unresolved');
blocked(conflict,'approve');
const held = act(conflict,'clarify');
assert.equal(held.stage,'held');
assert.equal(measurements(held).clarification_rounds,1);
blocked(held,'approve');
blocked(held,'release');
const amendment = begin(fixture,'rejected');
assert.equal(amendment.intake.version,3);
blocked(amendment,'reject','owner');
const rejected = act(amendment,'reject');
assert.equal(rejected.stage,'rejected');
blocked(rejected,'release');
for (const example of ['pending','store']) {
  const proof = begin(fixture,example).intake.proof;
  assert.deepEqual(proof,{reason:example,mark:null,ids:null});
}

// Invalidate the reviewed snapshot, clear displayed results and forbid replay
// after restoring the original bytes until a new review and release.
for (const mutate of [f => f.policy.version++, f => f.policy.text += ' ', f => f.intake.reference.cell = 'Metrics!C8',
  f => f.releases[0].ids[1] = 'o6', f => f.releases[0].consumers.chatbot.bundle_hash = 'missing',
  f => f.releases[0].reviews[0].hash = '0'.repeat(64), f => f.releases[0].source_sha256 = changed.source_sha256]) {
  const drift = structuredClone(fixture);
  mutate(drift);
  for (const [s, action] of [[approved, 'release'], [both, 'chatbot']]) {
    const stale = step(s, drift, action);
    assert.equal(stale.stage, 'stale');
    assert.deepEqual([stale.approval, stale.release, stale.uses], [null, null, []]);
    blocked(stale, 'agent');
  }
}
assert.equal(run('changed', 'cached').events.at(-1).outcome, 'Withheld');
const updated = run('changed', 'exact', 'submit', 'approve', 'release', 'agent', 'chatbot');
assert.deepEqual(changed.ids, ['o1','o2','o7']);
assert.deepEqual(updated.intake.records.map(r => r.id).sort(), ['M_GROSS_ADDS','SOURCE_ORDERS']);
assert.equal(measurements(updated).records_reviewed, 2);
assert.deepEqual(updated.uses.map(u => [u.version, u.value]), [[2,3],[2,3]]);
assert.notEqual(updated.uses[0].bundle, used.uses[0].bundle);
assert.equal(measurements(updated).consumer_two_remappings, 0);
console.log('PASS council review, release, withholding, revocation, changed pins, timings and reuse');
