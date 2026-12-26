/* Build a public static site from an explicit application/presentation allowlist. */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const cp = require('node:child_process');

const root = path.resolve(__dirname, '..');
const outputFlag = process.argv.indexOf('--output');
const output = path.resolve(root, outputFlag >= 0 ? process.argv[outputFlag + 1] : '_site');
if (path.dirname(output) !== root || path.basename(output) !== '_site') {
  throw new Error('Build output must be the repository _site directory.');
}
const application = [
  'index.html', 'styles.css','map.css','context-map.mjs', 'app.mjs', 'core.mjs', 'formats.mjs', 'utilities/authoring.mjs', 'utilities/oregon-2024.mjs',
  'utilities/rehearsal.css', 'utilities/rehearsal.mjs',
  'utilities/board.css', 'utilities/board.mjs', 'utilities/agents.css', 'utilities/agents.mjs', 'utilities/agent-worker.mjs',
  'benchmark.json', 'enterprise.css', 'enterprise.mjs',
  'guides/quickstart.html', 'guides/developer.html', 'guides/scaling.html',
];
const presentation = ['index.html'];
for (const name of application) if (!fs.statSync(path.join(root, 'workspace', name)).isFile()) throw new Error(`Missing application file: ${name}`);

const commitFlag = process.argv.indexOf('--commit');
const git = cp.spawnSync('git', ['rev-parse', 'HEAD'], {cwd: root, encoding: 'utf8'});
const commit = commitFlag >= 0 ? process.argv[commitFlag + 1] : (git.status === 0 ? git.stdout.trim() : 'local-archive');
if (!/^(?:[a-f0-9]{40}|local-archive)$/.test(commit || '')) throw new Error('Build commit must be an exact SHA or local-archive.');
const status = cp.spawnSync('git', ['status', '--porcelain', '--untracked-files=normal'], {cwd: root, encoding: 'utf8'});
const dirty = status.status === 0 && Boolean(status.stdout.trim());
const buildLabel = dirty ? 'local-uncommitted' : commit;
// The resolved deletion target is fixed to this repository's _site directory.
fs.rmSync(output, {recursive: true, force: true});
fs.mkdirSync(output);
function copy(source, destination) {
  const target = path.join(output, destination);
  fs.mkdirSync(path.dirname(target), {recursive: true});
  fs.copyFileSync(path.join(root, source), target);
}
for (const name of application) copy(path.join('workspace', name), name);
copy('workspace/utilities/briefing.html', 'presentation/index.html');
fs.writeFileSync(path.join(output, '.nojekyll'), '');
const index = path.join(output, 'index.html');
const home = fs.readFileSync(index, 'utf8').replaceAll('__PREFRONTAL_BUILD__', buildLabel);
const name = 'context-rehearsal.html';
copy('workspace/context-rehearsal.html', name);
application.push(name);
const agentPage = 'domain-agents.html';
const python = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
for (const [page, flag, marker, moduleName = 'pilot.domain_agents'] of [[agentPage, '--browser-evidence', '__DOMAIN_RECEIPTS__'],
                                    ['board.html', '--board-evidence', '__BOARD_RECEIPTS__'],
                                    ['enterprise.html', '--snapshot', '__ENTERPRISE_RECEIPTS__', 'pilot.enterprise_domains']]) {
  const receipts = JSON.parse(cp.execFileSync(python, ['-B', '-m', moduleName, flag], {cwd:root, encoding:'utf8'}));
  const template = fs.readFileSync(path.join(root, 'workspace', page), 'utf8');
  const captured = JSON.stringify(receipts).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  fs.writeFileSync(path.join(output, page), template.replace(marker, () => captured));
  application.push(page);
}

fs.writeFileSync(index, home);
const files = [...application, ...presentation.map(name => `presentation/${name}`), '.nojekyll'];
const manifest = {
  schema: 'prefrontal.pages.build.v1', source_commit: dirty ? null : commit,
  base_commit: commit, source_tree_dirty: dirty,
  application: 'browser-local context workspace',
  data_uploads: false, backend: 'disconnected',
  files: files.sort().map(name => ({path: name, bytes: fs.statSync(path.join(output, name)).size,
    sha256: crypto.createHash('sha256').update(fs.readFileSync(path.join(output, name))).digest('hex')})),
};
fs.writeFileSync(path.join(output, 'release.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log(JSON.stringify({output, source_commit: manifest.source_commit, source_tree_dirty: dirty, files: files.length + 1,
  bytes: manifest.files.reduce((total, file) => total + file.bytes, 0), private_artifacts: false}));
