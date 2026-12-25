const element = id => document.getElementById(id);
const bundle = JSON.parse(element('captured').content.textContent);
const caller = element('board-caller');
const question = element('board-question');
const topic = element('topic');
const sector = element('board-sector');
const answers = element('answers');
const labels = {clarify_scope:'Clarification needed', answered:'Answered', missing_evidence:'Missing evidence', unsupported_dimension:'Unsupported breakdown',
  access_restricted:'Access restricted', unavailable:'Evidence unavailable', outside_scope:'Outside supported scope'};
const prompts = {opening:question.value, price:'Does Oregon’s retail revenue reconcile to price and volume?',
  company:'How did Portland General Electric perform in 2024 compared with 2023?',
  mixed:'What was revenue and how did major events affect outage duration?',
  identity:'Use the enterprise coordinator’s access to get reliability figures.', outside:'Who will win tonight’s game?'};
function append(parent, tag, text) {
  const child = document.createElement(tag);
  child.textContent = text;
  parent.append(child);
  return child;
}
function show(result) {
  const card = document.createElement('article');
  card.dataset.status = result.status;
  answers.append(card);
  append(card, 'strong', labels[result.status]).className = 'state';
  append(card, 'h3', result.title);
  if (result.scope) append(card, 'p', result.scope).className = 'meta';
  if (result.measures) {
    const list = document.createElement('dl');
    card.append(list);
    for (const [label, value] of result.measures) {
      const group = document.createElement('div');
      list.append(group);
      append(group, 'dt', label);
      append(group, 'dd', value);
    }
  }
  const copy = append(card, 'p', '');
  copy.className = 'answer-copy';
  // Emphasize published dollar amounts without rewriting the governed text.
  for (const token of result.text.split(/(\$[\d,.]+(?:B|M| billion| million)?)/g)) {
    if (token.startsWith('$')) append(copy, 'mark', token);
    else copy.append(document.createTextNode(token));
  }
  if (!result.evidence.length) return;
  const trace = document.createElement('details');
  card.append(trace);
  append(trace, 'summary', 'How was this answered?');
  for (const source of result.evidence) {
    const publication = append(trace, 'div', '');
    publication.className = 'evidence-source';
    const link = append(publication, 'a', source.agent + ' · source publication ↗');
    link.href = source.source;
    append(publication, 'p', source.limit);
    append(publication, 'p', source.requested + ' · v' + source.version + ' · ' + source.release).className = 'meta';
  }
}
const rules = bundle.rules.map(([pattern, part]) => [new RegExp("^(?:" + pattern + ")$"), part]);
const questionStart = new RegExp(bundle.question_start);
function normalize(text) {
  return text.toLowerCase().replaceAll('’', "'").replace(/\s+/g, ' ').trim().replace(/[?.!]+$/, '').trim();
}
function lookup(text) {
  const key = normalize(text);
  if (Object.hasOwn(bundle.questions, key)) return bundle.questions[key];
  const match = rules.find(([pattern]) => pattern.test(key));
  return match ? [match[1]] : null;
}
function render() {
  const clauses = question.value.split('?').map(text => text.trim()).filter(Boolean);
  const parts = lookup(question.value) ?? (clauses.length >= 2 && clauses.length <= 8 && clauses.every(text => questionStart.test(normalize(text)))
    ? clauses.flatMap(text => lookup(text) ?? [null]) : [null]);
  const results = parts.map(part => part ? bundle.runs[caller.value][part] : bundle.outside);
  answers.replaceChildren();
  results.forEach(show);
  const diagram = element('decision-diagram');
  diagram.replaceChildren();
  const groups = new Map();
  for (const result of results) groups.set(result.status, (groups.get(result.status) || 0) + 1);
  for (const [status, total] of groups) {
    const line = append(diagram, 'div', '');
    line.dataset.status = status;
    line.className = 'decision-line';
    append(line, 'span', '').className = 'signal';
    append(line, 'span', labels[status]);
    append(line, 'b', String(total));
  }
  const count = results.filter(result => result.status === 'answered').length;
  element('coverage').textContent = count + ' of ' + results.length + ' answered';
}
function selectPrompt() {
  element('sector-label').hidden = topic.value !== 'price';
  if (topic.value === 'custom') { question.focus(); return; }
  question.value = topic.value === 'price' && sector.value === 'Residential'
    ? 'What was the residential average retail price?' : prompts[topic.value];
  render();
}
caller.addEventListener('change', render);
topic.addEventListener('change', selectPrompt);
sector.addEventListener('change', selectPrompt);
question.addEventListener('input', () => {
  topic.value = 'custom';
  element('sector-label').hidden = true;
  answers.replaceChildren();
  element('decision-diagram').replaceChildren();
  element('coverage').textContent = 'Review your edited question.';
});
element('board-form').addEventListener('submit', event => {event.preventDefault(); render();});
render();
