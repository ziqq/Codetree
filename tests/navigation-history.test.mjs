/*
 * https://github.com/ziqq/Codetree
 * Copyright (C) 2026 Anton Ustinoff
 * https://github.com/ziqq/Codetree/blob/main/LICENSE
 *
 * Back/Forward regression coverage through the View full factory and the
 * bounded history model. Provider replies and viewport geometry are controlled.
 */

import assert from 'node:assert/strict';
import test from 'node:test';
import {existsSync} from 'node:fs';
import {mkdtemp, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {bundle} from './helpers/content.mjs';
import {dom, frames, install} from './helpers/dom.mjs';
import {installDiffViewport} from './helpers/diff-viewport.mjs';
import {installViewerSearchDOM, keyEvent} from './helpers/viewer-search.mjs';

const directory = await mkdtemp(join(tmpdir(), 'codetree-navigation-history-'));
const modulePath = join(directory, 'content.mjs');
await writeFile(modulePath, await bundle());
const content = await import(pathToFileURL(modulePath));
await rm(directory, {recursive: true, force: true});
// The model is optional at import time so the behavior tests below fail on missing controls on older checkouts.
const historyModule = new URL('../src/content/viewer/file-history.js', import.meta.url);
const model = existsSync(historyModule) ? await import(historyModule) : {};
const {createRoot, createState, getOwner, untrackActions, withOwner} = content;
const reviewSHA = 'c'.repeat(40);
const baseSHA = 'd'.repeat(40);
const paths = ['src/a.js', 'src/b.js', 'src/legacy.js'];

/** Gives asynchronous viewer work a timer/I/O turn without consuming explicit stylesheet events. */
async function turn() {
  await new Promise(resolve => setTimeout(resolve, 0));
}

/** Returns the owned Back/Forward controls of one viewer scope by their accessible labels. */
function historyControls(scope) {
  const back = scope.querySelector('[aria-label="Back"]');
  const forward = scope.querySelector('[aria-label="Forward"]');
  assert.ok(back && forward, 'The viewer exposes Back and Forward navigation controls.');
  return {back, forward};
}

/** Reads both controls' availability as [Back enabled, Forward enabled]. */
function available(scope) {
  const {back, forward} = historyControls(scope);
  return [!back.disabled, !forward.disabled];
}

/** Clicks an enabled history control and completes its file/style work. */
async function traverse(ui, scope, label) {
  const control = historyControls(scope)[label === 'Back' ? 'back' : 'forward'];
  assert.equal(control.disabled, false, `${label} is available`);
  await ui.settle(control.fire('click'));
  ui.clock.flush();
}

/** Opens source-line mode through the active viewer's keyboard handler and submits one line. */
async function goToLine(ui, scope, body, number, side) {
  body.focus();
  const open = keyEvent(body, 'g', {ctrlKey: true});
  await ui.window.fire('keydown', open);
  assert.equal(open.defaultPrevented, true, 'The active viewer handles its Go to line shortcut.');
  const bar = scope.querySelector('.viewer-find');
  assert.equal(bar?.hidden, false);
  if (side) {
    const choice = bar
      .querySelector('.viewer-line-revision')
      .querySelectorAll('button')
      .find(button => button.textContent === side);
    await choice.fire('click');
  }
  const input = bar.querySelector('input');
  input.value = `:${number}`;
  await input.fire('input');
  await ui.window.fire('keydown', keyEvent(input, 'Enter'));
  ui.clock.flush();
  assert.equal(bar.hidden, true, 'A successful jump closes the shared field.');
}

/** Selects a public diff layout and completes its repaint. */
async function layout(ui, scope, label) {
  const target = scope
    .querySelector('.diff-layout')
    .querySelectorAll('button')
    .find(button => button.textContent === label);
  assert.ok(target, `Expected ${label} layout control`);
  await ui.settle(target.fire('click'));
  ui.clock.flush();
}

/** Builds a replaced block where Old 22 and New 22 share one split row but different unified rows. */
function pairedRevision() {
  const before = Array.from({length: 220}, (_, index) => `export const source${index + 1} = ${index + 1};`);
  before[20] = "const oldOnly = 'beacon';";
  before[21] = "const oldPair = 'old branch';";
  before[22] = "const removedOnly = 'gone';";
  before[180] = '// shared beacon';
  const added = ["const newOnly = 'beacon';", "const newPair = 'new branch';"];
  return {
    before: before.join('\n'),
    after: [...before.slice(0, 20), ...added, ...before.slice(23)].join('\n'),
    file: {
      status: 'modified',
      additions: 2,
      deletions: 3,
      patch: [
        '@@ -21,3 +21,2 @@',
        ...before.slice(20, 23).map(line => '-' + line),
        ...added.map(line => '+' + line),
      ].join('\n'),
    },
  };
}

test('navigation history model dedupes, truncates the forward branch and stays bounded', () => {
  assert.equal(typeof model.createNavigationHistory, 'function', 'The history model is available.');
  const history = model.createNavigationHistory(3);
  const at = (path, top, key = 'main') => ({key, path, position: {top, left: 0}});
  assert.equal(history.canBack(null), false);
  history.visit(null, at('a', 0));
  history.visit(at('a', 0), at('a', 0));
  assert.equal(history.entries.length, 1, 'A visit to the same row of the same file is not a new point.');
  history.visit(at('a', 220), at('b', 0));
  assert.deepEqual(
    history.entries.map(entry => [entry.path, entry.position.top]),
    [
      ['a', 220],
      ['b', 0],
    ],
    'The departure position updates the current entry.',
  );
  assert.equal(history.canForward(at('b', 0)), false);
  const target = history.back(at('b', 440));
  assert.deepEqual([target.entry.path, target.entry.position.top], ['a', 220]);
  assert.equal(history.index, 1, 'Back does not move the pointer before the owner restores the target.');
  assert.equal(history.entries[1].position.top, 440, 'Back saves the current position.');
  assert.equal(history.commit(target), true);
  assert.equal(history.canBack(at('a', 220)), false);
  assert.equal(history.canForward(at('a', 220)), true);
  history.visit(at('a', 220), at('c', 0));
  assert.deepEqual(
    history.entries.map(entry => entry.path),
    ['a', 'c'],
    'A new visit discards the forward branch.',
  );
  history.visit(at('c', 0), at('d', 0));
  history.visit(at('d', 0), at('e', 0));
  assert.deepEqual(
    history.entries.map(entry => entry.path),
    ['c', 'd', 'e'],
    'The oldest entries are dropped at the bound.',
  );
  assert.equal(history.index, 2);
  assert.equal(
    history.canBack(at('e', 0), entry => entry.key === 'feature'),
    false,
    'Other scopes are skipped.',
  );
  assert.equal(history.back(at('e', 0), entry => entry.path !== 'd').entry.path, 'c');
  assert.equal(
    history.back(at('x', 0)).entry.path,
    'd',
    'Away from the pointer, Back still steps to the previous point.',
  );
  assert.equal(history.back(at('d', 0)).entry.path, 'c', 'An unrecorded return to a neighbour steps from it.');
  assert.equal(history.forward(at('d', 0)).entry.path, 'e');
  assert.equal(model.maxNavigationHistory, 50);
  history.clear();
  assert.deepEqual([history.entries, history.index], [[], -1]);
});

/** Composes the production View full dialog around three changed files with controlled revisions. */
function modalFixture(t) {
  const {document, window} = dom();
  installDiffViewport(document);
  installViewerSearchDOM(document);
  const clock = frames();
  install(t, {
    document,
    window,
    requestAnimationFrame: clock.requestAnimationFrame,
    cancelAnimationFrame: clock.cancelAnimationFrame,
  });
  const viewer = document.createElement('dialog');
  viewer.showModal = () => {
    viewer.open = true;
  };
  viewer.close = () => {
    viewer.open = false;
    void viewer.fire('close');
  };
  document.body.append(viewer);
  const data = pairedRevision();
  const errors = [];
  const app = createRoot(dispose => {
    const state = createState();
    state.context = {origin: 'https://github.com', provider: 'github', owner: 'sample', repo: 'repo', kind: 'pull'};
    state.diff = {
      base: {owner: 'sample', repo: 'repo', sha: baseSHA},
      head: {owner: 'sample', repo: 'repo', sha: reviewSHA},
      files: paths.map(filename => ({filename, ...data.file})),
    };
    const app = {
      owner: getOwner(),
      state,
      dispose,
      view: {viewer},
      toast: text => errors.push(text),
      run: callback => {
        const owned = withOwner(callback);
        return (...args) =>
          Promise.resolve()
            .then(() => owned(...args))
            .catch(error => errors.push(error.message));
      },
      diffURL: async () => 'https://github.com/sample/repo/pull/1/files',
      async rpc(type, message) {
        assert.equal(type, 'FILE');
        return message.source.sha === baseSHA ? data.before : data.after;
      },
    };
    Object.assign(app, untrackActions(content.createViewer(app)));
    return app;
  });
  t.after(app.dispose);

  /** Completes asynchronous file loads and owned frames. */
  async function settle(operation) {
    await operation;
    for (let index = 0; index < 5; index++) {
      clock.flush();
      await turn();
    }
  }
  return {
    app,
    viewer,
    document,
    window,
    clock,
    errors,
    settle,
    /** The open file's visible title. */
    path: () => viewer.querySelector('.viewer-heading').querySelector('strong').textContent,
    body: () => viewer.querySelector('.viewer-body'),
    /** Opens a changed file from outside the dialog, as the sidebar does. */
    show: path => settle(app.showDiff(content.diffNode(state().files.find(file => file.filename === path)))),
    /** Clicks a public bottom-bar file control. */
    step: label => settle(viewer.querySelector(`[aria-label="${label}"]`).fire('click')),
  };

  /** Reads the dialog's current diff state. */
  function state() {
    return app.state.diff;
  }
}

/** Scrolls the unified modal viewport through its real scroll listener. */
async function modalScroll(ui, top) {
  const body = ui.body();
  body.scrollTop = top;
  await body.fire('scroll');
  ui.clock.flush();
}

test('View full Back and Forward restore previous/next changed files and keep Close last', async t => {
  const ui = modalFixture(t);
  await ui.show(paths[0]);
  assert.deepEqual(available(ui.viewer), [false, false], 'The initial open records only its start point.');
  const actions = ui.viewer.querySelector('.viewer-actions');
  assert.equal(actions.querySelectorAll('button').at(-1).getAttribute('aria-label'), 'Close viewer');
  const order = actions.children;
  assert.ok(
    order.indexOf(actions.querySelector('.viewer-history')) < order.indexOf(actions.querySelector('.viewer-tools')),
    'History controls precede the find tools.',
  );
  await modalScroll(ui, 880);
  await ui.step('Next changed file');
  assert.equal(ui.path(), paths[1]);
  await modalScroll(ui, 440);
  await traverse(ui, ui.viewer, 'Back');
  assert.equal(ui.path(), paths[0]);
  assert.equal(ui.body().scrollTop, 880);
  assert.deepEqual(available(ui.viewer), [false, true]);
  assert.equal(
    ui.viewer.querySelector('.viewer-actions').querySelectorAll('button').at(-1).getAttribute('aria-label'),
    'Close viewer',
    'Re-created shells keep Close last.',
  );
  await traverse(ui, ui.viewer, 'Forward');
  assert.equal(ui.path(), paths[1]);
  assert.equal(ui.body().scrollTop, 440);
  assert.deepEqual(available(ui.viewer), [true, false]);
  ui.viewer.close();
  await ui.settle();
  await ui.show(paths[1]);
  assert.deepEqual(available(ui.viewer), [false, false], 'Closing the dialog clears its history.');
  assert.deepEqual(ui.errors, []);
});

test('View full history restores exact Old and New rows in either diff layout', async t => {
  const ui = modalFixture(t);
  await ui.show(paths[0]);
  await layout(ui, ui.viewer, 'Side-by-side');
  const panes = () => ui.body().querySelectorAll('.split-diff-pane');
  await goToLine(ui, ui.viewer, ui.body(), 22, 'Old');
  assert.deepEqual(
    panes().map(pane => pane.scrollTop),
    [21 * 22, 21 * 22],
  );
  await goToLine(ui, ui.viewer, ui.body(), 22, 'New');
  assert.deepEqual(
    panes().map(pane => pane.scrollTop),
    [21 * 22, 21 * 22],
    'Old 22 and New 22 share one split row.',
  );
  await goToLine(ui, ui.viewer, ui.body(), 110, 'New');
  await ui.step('Next changed file');
  await layout(ui, ui.viewer, 'Unified');
  await traverse(ui, ui.viewer, 'Back');
  assert.equal(ui.path(), paths[0]);
  assert.equal(ui.body().scrollTop, 112 * 22);
  await traverse(ui, ui.viewer, 'Back');
  assert.equal(ui.body().scrollTop, 24 * 22, 'The New row is restored, not its paired Old row.');
  await traverse(ui, ui.viewer, 'Back');
  assert.equal(ui.body().scrollTop, 21 * 22, 'The exact Old row is restored.');
  await layout(ui, ui.viewer, 'Side-by-side');
  assert.deepEqual(
    panes().map(pane => pane.scrollTop),
    [21 * 22, 21 * 22],
  );
  await traverse(ui, ui.viewer, 'Forward');
  await layout(ui, ui.viewer, 'Unified');
  assert.equal(ui.body().scrollTop, 24 * 22, 'Split restoration keeps the canonical New anchor.');
  assert.deepEqual(ui.errors, []);
});
