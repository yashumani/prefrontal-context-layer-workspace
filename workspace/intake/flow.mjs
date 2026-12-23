import {preview, compare} from './proof.mjs';

// Synthetic state only. The Python registry runs when the demo is built.
// Each click replays local evidence. No browser action grants real authority.
const actors = {
  exact: 'analyst', format: 'analyst', unresolved: 'analyst', clarify: 'analyst',
  submit: 'owner', approve: 'checker', reject: 'checker',
  release: 'publisher', agent: 'agent', chatbot: 'chatbot', revoke: 'access',
  cached: 'chatbot', fresh: 'chatbot'
};
const copy = value => JSON.parse(JSON.stringify(value));
const roleNames = {
  analyst: 'Intake reviewer', owner: 'Product owner', checker: 'Council reviewer', publisher: 'Release owner',
  agent: 'Agent', chatbot: 'Chatbot', access: 'Access owner'
};
const reference = value => JSON.stringify(value);

// A proposal and every subsequent action refer to the same snapshot. Each
// case is independent. A rejected amendment can only be declined, never used.
export function begin(fixture, example = 'allowed') {
  const release = fixture.releases[['changed','rejected'].includes(example) ? 1 : 0];
  const row = preview(copy(fixture.intake), example, fixture.rejected);
  const proof = compare(fixture, release, row);
  const intake = {
    example, row, proof, source:copy(fixture.source), version:row.version,
    orders: example === 'pending' ? fixture.pending_sha256 : release.source_sha256,
    records: example === 'pending' ? [] : example === 'rejected'
      ? [copy(fixture.rejected)] : copy(release.reviews)
  };
  return {
    example, intake, original:reference(intake), expected:reference(fixture),
    stage:'compare', mark:null, maker:null, approval:null, release:null,
    denied:false, uses:[], events:[], started:null, reviewed:null, trusted:null,
    decisions:0, clarifications:0
  };
}

export function step(state, fixture, action, actor = actors[action], now = performance.now(),
                     requested = state.intake.version, target = state.original, access = true) {
  const {intake,stage} = state;
  const event = (outcome, detail, changes = {}) => ({
    ...state, ...changes, events:[...state.events, {actor,action,outcome,detail}]
  });
  const block = message => event('Blocked',message);
  const checks = fixture.checks;
  const changed = state.example !== intake.example || state.original !== reference(intake) ||
    state.expected !== reference(fixture);
  if (changed) return event('Withheld','The evidence changed. Start a new review.',
    {stage:'stale',uses:[],approval:null,release:null});
  if (action === 'approve' && actor === state.maker && state.maker)
    return block('The maker cannot approve their own submission · ' + checks.self);
  if (!Object.hasOwn(actors,action) || actor !== actors[action]) return block('This role cannot perform that action.');
  if (requested !== intake.version) return block(action === 'release'
    ? 'Release must name the approved version · ' + checks.wrong_version
    : 'The review target differs from the submitted version.');
  if (state.example === 'changed' && stage !== 'released' && action === 'cached')
    return event('Withheld','Source bytes changed. The previous release is stale · ' + checks.stale_source);
  if (stage === 'compare') {
    if (action === 'unresolved') return event('Unresolved','Approval and release are blocked.',
      {stage:'owner',mark:action});
    if (action === 'reject' && state.example === 'rejected') return event('Rejected',
      'The v3 amendment contradicts the rule. Publication blocked · ' + checks.rejected,
      {stage:'rejected',decisions:1});
    if (!intake.proof.mark || action !== intake.proof.mark)
      return block('Only a verified transfer can be submitted.');
    return event('Verified',action === 'exact' ? 'Wording and order IDs match.' :
      'Only the display line break differs. The original wording remains pinned.',
      {stage:'ready',mark:action});
  }
  if (stage === 'owner' && action === 'clarify')
    return event('Unresolved','Flagged locally for the product owner. No message sent.',
      {stage:'held',clarifications:1});
  if (stage === 'ready' && action === 'submit' && state.mark && state.mark === intake.proof.mark)
    return event('Submitted','The original wording and evidence are pinned to this submission.',
      {stage:'review', maker:actor, started:now});
  if (stage === 'review' && action === 'reject')
    return event('Rejected','The reviewer declined this version. A correction requires a new submission.',
      {stage:'rejected', decisions:1, reviewed:now});
  if (stage === 'review' && action === 'approve') {
    if (!intake.proof.mark || state.mark !== intake.proof.mark) return block('Transfer unverified.');
    if (target !== state.original) return block('The submitted content hash differs · ' + checks.wrong_hash);
    return event('Approved','Only the exact submitted records passed review. Release is still pending.',
      {stage:'approved', approval:state.original, reviewed:now, decisions:1});
  }
  if (action === 'release') {
    if (target !== state.original) return block('The release does not match the checked content.');
    if (stage !== 'approved' || state.approval !== state.original)
      return block('This version has no releasable approval · ' + checks.premature);
    return event('Released','The release owner selected the exact reviewed version.',
      {stage:'released',release:state.approval});
  }
  if (stage !== 'released' || state.release !== state.original || state.release !== state.approval)
    return block('No current release for this version · ' + checks.approved_only);
  if (action === 'revoke') {
    if (!state.uses.some(use => use.actor === 'chatbot')) return block('Replay the chatbot first.');
    return event('Revoked','Chatbot access removed. Its previous result is no longer displayed.',
      {denied:true,uses:state.uses.filter(use => use.actor !== 'chatbot')});
  }
  if (['chatbot','cached','fresh'].includes(action) && state.denied)
    return event('Withheld',(action === 'cached' ? 'Cached result blocked · ' + checks.revoked_cached :
      'Fresh retrieval blocked · ' + checks.revoked_fresh));
  if (!['agent','chatbot'].includes(action)) return block('This step is unavailable.');
  if (!access) return event('Withheld','This consumer lacks source access. No result returned.',
    {uses:state.uses.filter(use => use.actor !== actor)});
  const current = fixture.releases.find(r => r.revision === intake.version);
  if (action === 'chatbot' && !state.uses.some(use => use.actor === 'agent'))
    return block('Replay the existing report first.');
  if (!current?.consumers) return event('Withheld','The release receipt is unavailable.', {uses:[]});
  const receipt = current.consumers[actor];
  const first = current.consumers.agent;
  if (!current.source_sha256 || !receipt?.bundle_hash || receipt.bundle_hash !== first?.bundle_hash ||
      receipt.value !== first.value || receipt.value !== current.ids.length)
    return event('Withheld','The independent receipt does not match the released report.');
  const use = {actor,version:intake.version,bundle:receipt.bundle_hash,value:receipt.value};
  return event('Allowed','Context and source checks passed for this consumer.',
    {uses:[...state.uses.filter(x => x.actor !== actor),use], trusted:state.trusted ?? now});
}

export function measurements(s) {
  return {
    to_replay_ms:s.trusted === null ? null : s.trusted - s.started,
    council_elapsed_ms:s.reviewed === null ? null : s.reviewed - s.started,
    reviewer_decisions:s.decisions, clarification_rounds:s.clarifications,
    records_reviewed:s.decisions ? s.intake.records.length : 0,
    consumer_two_remappings:s.uses.some(x => x.actor === 'chatbot')
      ? new Set(s.uses.map(x => x.bundle)).size - 1 : null
  };
}
