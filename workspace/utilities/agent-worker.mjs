// One disposable worker per routed call. Its snapshot is already restricted to the simulated caller.
let receipt;
self.onmessage = ({data}) => {
  if (data.type === 'bind' && !receipt) {
    receipt = data.receipt;
    return;
  }
  if (data.type !== 'get' || !receipt) return;
  const requested = data.record;
  if (requested !== receipt.requested) {
    self.postMessage({agent:receipt.agent, requested, status:'withheld', reason:'record_scope_denied'});
  } else {
    self.postMessage(receipt);
  }
  self.close();
};
