// Generate the same standalone, offline exercise for Pages and browser tests.
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {createDemo} from '../workspace/demo.mjs';
import {begin} from '../workspace/intake/flow.mjs';
import {compose} from '../workspace/core.mjs';

const read = name => readFileSync(new URL('../workspace/intake/' + name, import.meta.url), 'utf8').replaceAll('\r\n', '\n');
export async function createFixture() {
  const evidence = JSON.parse(execFileSync(process.env.PYTHON || 'python3', ['-B','-m','pilot.council_rehearsal'],
    {cwd:new URL('../', import.meta.url)}));
  const {records, intent} = await compose(await createDemo(), {
    measure: 'M_GROSS_ADDS', selectors: ['CHANNEL_ONLINE', 'PRODUCT_POSTPAID', 'PERIOD_2026_09']
  });
  const policy = records.find(({record}) => record.id === 'POLICY_COMPLETED_ONLY').record;
  const pinned = evidence.policy;
  if (policy.spec.rule !== pinned.text || policy.version !== pinned.version || policy.id !== pinned.id)
    throw new Error('The workspace policy differs from the reviewed evidence.');
  const metric = records.find(({record}) => record.id === intent.measure.id).record;
  const orders = metric.spec.source;
  const baseIds = [orders, ...intent.selectors.map(s => s.dimension)];
  const pins = [
    intent.measure, ...intent.selectors.map(({id,version}) => ({id,version})),
    ...baseIds.map(id => ({id,version:records.find(({record}) => record.id === id).record.version})),
    // G_REVIEWED is the native guide built from the pinned workspace policy.
    {id:'G_REVIEWED',version:pinned.version}
  ];
  const source = {
    pins, orders,
    reference: {sheet: pinned.sheet, cell: pinned.cell, version: policy.version, policy: policy.id},
    text: policy.spec.rule, owner: policy.owner, id: intent.measure.id,
    ...Object.fromEntries(intent.selectors.map(({dimension, value}) => [dimension.toLowerCase(), value]))
  };
  // The intake copy is a separate, hand-authored synthetic example. Never copy the
  // reference into it here: a drifted policy must fail the side-by-side check.
  const fixture = {...evidence, source, intake: JSON.parse(read('council.json'))};
  for (const example of ['allowed','changed']) {
    if (begin(fixture,example).intake.proof.mark !== 'exact')
      throw new Error('The reviewed records and intake no longer match the workspace.');
  }
  return fixture;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const encoded = JSON.stringify(await createFixture()).replaceAll('<', '\\u003c');
  // Inline local modules in dependency order so the file works offline with no network.
  const script = 'const evidence = ' + encoded + ';\n' + read('proof.mjs') + '\n' +
    read('flow.mjs').replace("import {preview, compare} from './proof.mjs';", '') + '\n' + read('review.mjs');
  const style = read('review.css');
  const pin = text => createHash('sha256').update(text).digest('base64');
  const html = read('review.html')
    .replace('__CSS_HASH__', pin(style)).replace('__JS_HASH__', pin(script))
    .replace('__CSS__', () => style).replace('__JS__', () => script);
  process.stdout.write(html);
}
