import assert from 'node:assert/strict';
import {readdirSync, readFileSync} from 'node:fs';
import {basename, dirname, join, sep} from 'node:path';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {parseAst} from 'vite';

const root = fileURLToPath(new URL('../src/', import.meta.url));
const modules = new Map();
for (const file of readdirSync(root, {recursive:true})) {
  if (!/\.jsx?$/.test(file)) continue;
  const source = readFileSync(join(root, file), 'utf8');
  modules.set(file, parseAst(source, {jsx:file.endsWith('.jsx')}).body);
}

function componentNames(statement) {
  const node = statement.declaration ?? statement;
  if (node.type === 'FunctionDeclaration' || node.type === 'ClassDeclaration') return [node.id?.name];
  if (node.type !== 'VariableDeclaration') return [];
  return node.declarations.filter(({init}) =>
    ['ArrowFunctionExpression', 'FunctionExpression'].includes(init?.type) ||
    ['memo', 'forwardRef'].includes(init?.callee?.name)
  ).map(({id}) => id.name);
}

test('each JSX view has one named component matching its file', () => {
  for (const [file, body] of modules) {
    if (!file.endsWith('.jsx') || file === 'main.jsx' || file === 'dev.jsx') continue;
    const names = body.flatMap(componentNames).filter(name => /^[A-Z]/.test(name));
    assert.deepEqual(names, [basename(file, '.jsx')], file);
  }
});

function dependencies(file) {
  return modules.get(file).flatMap(node => {
    const source = node.source?.value;
    if (!source?.startsWith('.')) return [];
    const target = join(dirname(file), source);
    return modules.has(target) ? [target] : [];
  });
}

test('static imports within the React source tree stay acyclic', () => {
  const done = new Set();
  const stack = new Set();
  function visit(file) {
    if (done.has(file)) return;
    assert.ok(!stack.has(file), [...stack, file].join(' -> '));
    stack.add(file);
    for (const target of dependencies(file)) visit(target);
    stack.delete(file);
    done.add(file);
  }
  for (const file of modules.keys()) visit(file);
});

test('live overlay and shared modules never pull in Studio or console screens', () => {
  const visited = new Set();
  function check(file) {
    if (visited.has(file)) return;
    visited.add(file);
    for (const target of dependencies(file)) {
      const area = target.split(sep)[0];
      assert.ok(area !== 'studio' && area !== 'console', `${file} imports ${target}`);
      check(target);
    }
  }
  for (const file of modules.keys()) {
    if (['overlay', 'shared'].includes(file.split(sep)[0])) check(file);
  }
});
