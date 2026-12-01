/*
 * https://github.com/ziqq/Codetree
 * Copyright (C) 2026 Anton Ustinoff
 * https://github.com/ziqq/Codetree/blob/main/LICENSE
 *
 * Native file and diff navigation through the mounted content script.
 */

import assert from 'node:assert/strict';
import test from 'node:test';
import {setTimeout as turn} from 'node:timers/promises';
import {bundle} from './helpers/content.mjs';
import {dom, frames, install, Node} from './helpers/dom.mjs';
import {installViewerSearchDOM, keyEvent} from './helpers/viewer-search.mjs';
import {preferences} from '../src/shared/preferences.js';

const {mount} = await import(
  `data:text/javascript;base64,${Buffer.from(await bundle({mount: true})).toString('base64')}`
);
const baseSHA = 'a'.repeat(40);
const headSHA = 'b'.repeat(40);
const path = 'example.js';

/** Supplies provider replies and DOM events to the same entry point used by the content script. */
function fixture(t, provider) {
  const {document, window} = dom();
  installViewerSearchDOM(document);
  const clock = frames();
  const gitlab = provider === 'gitlab';
  const root = gitlab ? 'https://gitlab.com/team/nested/repo' : 'https://github.com/sample/repo';
  const project = root + (gitlab ? '/-' : '');
  const requests = [];
  const assigned = [];
  const replaced = [];
  const opened = [];
  const nativeMain = document.createElement('main');
  const shadows = [];
  const loadedLinks = new WeakSet();
  let savedWorkspace = {paths: [], active: '', positions: [], page: '', accountID: ''};
  document.body.append(nativeMain);
  document.documentElement = document.body;
  document.addEventListener = document.body.addEventListener.bind(document.body);
  document.removeEventListener = document.body.removeEventListener.bind(document.body);
  const createElement = document.createElement.bind(document);
  document.createElement = tag => {
    const node = createElement(tag);
    const attachShadow = node.attachShadow.bind(node);
    node.attachShadow = () => {
      const shadow = attachShadow();
      shadows.push(shadow);
      return shadow;
    };
    if (tag === 'dialog') {
      node.open = false;
      node.showModal = () => (node.open = true);
      node.close = () => {
        node.open = false;
        return node.fire('close');
      };
    }
    return node;
  };

  /** Observes native navigation without leaving the provider fixture. */
  function locationFor(url) {
    return Object.assign(new URL(url), {assign: value => assigned.push(value)});
  }

  /** Returns the provider-specific descriptor for an immutable source revision. */
  function source(sha) {
    return gitlab ? {project: 'team/nested/repo', sha} : {owner: 'sample', repo: 'repo', sha};
  }

  /** Supplies the code tree and a one-line reviewed change. */
  async function sendMessage(message) {
    const {type, context} = message;
    requests.push(message);
    let value;
    switch (type) {
      case 'STATE':
        value = {accounts: [], selectedAccounts: {}, bookmarks: [], hosts: [], preferences: preferences({open: true})};
        break;
      case 'INIT':
        value = {
          ref: 'main',
          path: context.kind === 'blob' ? path : '',
          commitSHA: headSHA,
          treeSHA: headSHA,
          repository: {default_branch: 'main'},
        };
        break;
      case 'TREE':
        value = {entries: [{type: 'blob', path}], lazy: false};
        break;
      case 'DIFF':
        value = {
          base: source(baseSHA),
          head: source(headSHA),
          files: [{filename: path, status: 'modified', additions: 1, deletions: 1, patch: '@@ -1 +1 @@\n-old\n+new'}],
          comments: [],
          viewed: {},
          viewedMode: gitlab ? 'local' : 'github',
          warnings: [],
        };
        break;
      case 'FILE':
        value = message.source.sha === baseSHA ? 'old\n' : 'new\n';
        break;
      // The control run on unchanged dev can load and save its old workspace normally.
      case 'FILE_TABS':
        if (message.value) savedWorkspace = {...message.value, accountID: ''};
        value = savedWorkspace;
        break;
      default:
        throw new Error(`Unexpected request: ${type}`);
    }
    return {ok: true, value};
  }

  /** Represents the unused host mutation observations in this fixture. */
  class MutationObserver {
    /** Ignores browser mutations, which this fixture delivers as explicit route events. */
    observe() {}
    /** Releases an inert fixture observer. */
    disconnect() {}
  }

  install(t, {
    document,
    window,
    Element: Node,
    MutationObserver,
    matchMedia: () => window,
    getComputedStyle: node => node.style,
    location: locationFor(root),
    history: {replaceState: (_state, _title, url) => replaced.push(url)},
    CSS: {escape: value => value},
    chrome: {
      runtime: {
        getURL: value => `chrome-extension://fixture/${value}`,
        onMessage: {addListener() {}, removeListener() {}},
        sendMessage,
      },
    },
    requestAnimationFrame: clock.requestAnimationFrame,
    cancelAnimationFrame: clock.cancelAnimationFrame,
  });
  window.open = (...args) => opened.push(args);
  const app = mount();
  t.after(() => app.dispose());

  /** Lets the mounted sidebar and any linked styles finish bootstrapping. */
  async function settle(ready = () => app.uiReady && !app.state.filesLoading) {
    for (let attempt = 0; attempt < 100; attempt++) {
      for (const shadow of shadows) {
        for (const link of shadow.querySelectorAll('link')) {
          if (loadedLinks.has(link)) continue;
          loadedLinks.add(link);
          await link.fire('load');
        }
      }
      clock.flush();
      if (ready()) return;
      await turn(0);
    }
    assert.fail(`Content did not settle: ${app.state.filesError || app.view.toastBox.textContent}`);
  }

  /** Drives stylesheet completion while waiting for an owned page handler. */
  async function complete(operation) {
    let finished = false;
    const pending = operation.then(() => (finished = true));
    await settle(() => finished);
    await pending;
  }

  /** Delivers the navigation event used by the mounted extension. */
  async function navigate(url) {
    globalThis.location = locationFor(url);
    await complete(window.fire('popstate'));
  }

  /** Clicks the actual virtual tree row with optional browser modifiers. */
  async function clickFile(modifiers) {
    const row = app.view.spacer.querySelector(`[data-path="${path}"]`);
    assert.ok(row, `Expected a file row for ${path}.`);
    await complete(row.fire('click', modifiers));
  }

  /** Activates a loaded Quick Open result via Enter. */
  async function quickOpen(query) {
    app.openQuickOpen();
    const palette = app.view.shadow.querySelector('.quick-open');
    const input = palette.querySelector('input');
    input.value = query;
    await input.fire('input');
    await window.fire('keydown', keyEvent(input, 'Enter', {isTrusted: true}));
    await settle(() => !palette.open);
  }

  return {
    app,
    document,
    nativeMain,
    root,
    project,
    requests,
    assigned,
    opened,
    replaced,
    settle,
    navigate,
    clickFile,
    quickOpen,
  };
}

for (const provider of ['github', 'gitlab']) {
  test(`${provider}: Code file rows and Quick Open navigate to native files`, async t => {
    const ui = fixture(t, provider);
    await ui.settle();
    const blob = `${ui.project}/blob/main/${path}`;
    await ui.clickFile();
    assert.deepEqual(ui.assigned.splice(0), [blob]);
    await ui.clickFile({metaKey: true});
    assert.deepEqual(ui.opened, [[blob, '_blank', 'noopener']]);
    await ui.quickOpen(path);
    assert.deepEqual(ui.assigned.splice(0), [blob]);
    await ui.quickOpen(`${path}:7`);
    assert.deepEqual(ui.assigned, [`${ui.project}/blob/${headSHA}/${path}#L7`]);
    assert.deepEqual(
      ui.requests.filter(message => ['FILE', 'FILE_TABS'].includes(message.type)),
      [],
    );
    assert.ok(!ui.document.getElementById('codetree-file-workspace'));
    assert.equal(ui.app.view.toastBox.textContent, '');
  });

  test(`${provider}: loading a native file or returning to the list never mounts the full-width panel`, async t => {
    const ui = fixture(t, provider);
    await ui.settle();
    for (const url of [
      `${ui.project}/blob/main/${path}`,
      provider === 'gitlab' ? `${ui.project}/merge_requests` : `${ui.root}/pulls`,
      ui.root,
    ]) {
      await ui.navigate(url);
      assert.ok(!ui.document.getElementById('codetree-file-workspace'));
      assert.equal(ui.app.view.viewer.open, false);
    }
    assert.deepEqual(
      ui.requests.filter(message => ['FILE', 'FILE_TABS'].includes(message.type)),
      [],
    );
    assert.equal(ui.app.view.toastBox.textContent, '');
  });

  for (const kind of ['request', 'commit']) {
    test(`${provider}: ${kind} file rows reveal native diffs and source loads through View full`, async t => {
      const ui = fixture(t, provider);
      await ui.settle();
      const gitlab = provider === 'gitlab';
      const page = kind === 'commit' ? `/commit/${headSHA}` : gitlab ? '/merge_requests/41/diffs' : '/pull/41/changes';
      await ui.navigate(`${ui.project}${page}`);
      assert.equal(ui.app.view.viewer.open, false);
      assert.ok(!ui.document.getElementById('codetree-file-workspace'));

      const hash = Buffer.from(
        await crypto.subtle.digest(gitlab ? 'SHA-1' : 'SHA-256', new TextEncoder().encode(path)),
      ).toString('hex');
      const anchor = `${gitlab ? '' : 'diff-'}${hash}`;
      const url = `${ui.project}${page}${gitlab && kind === 'request' ? `?file_path=${path}` : ''}#${anchor}`;
      let revealed = 0;
      const card = ui.document.createElement('article');
      card.id = anchor;
      card.scrollIntoView = () => revealed++;
      ui.nativeMain.append(card);
      await ui.clickFile();
      assert.equal(revealed, 1);
      assert.deepEqual(ui.replaced, [url]);
      await ui.clickFile({ctrlKey: true});
      assert.deepEqual(ui.opened, [[url, '_blank', 'noopener']]);
      await ui.quickOpen(`${path}:1`);
      assert.deepEqual(ui.assigned, [`${ui.project}/blob/${headSHA}/${path}#L1`]);
      assert.deepEqual(
        ui.requests.filter(message => ['FILE', 'FILE_TABS'].includes(message.type)),
        [],
      );

      const viewer = ui.app.view.viewer;
      const full = ui.app.view.spacer.querySelector(`[aria-label="Full-file diff: ${path}"]`);
      assert.ok(full);
      await full.fire('click');
      assert.equal(viewer.open, true);
      await ui.settle(() => Boolean(viewer.querySelector('.code-spacer')));
      assert.ok(viewer.querySelector('.viewer-find-toggle'));
      assert.deepEqual(
        ui.requests.filter(message => message.type === 'FILE').map(message => message.source.sha),
        [baseSHA, headSHA],
      );
      const close = viewer.querySelector('[aria-label="Close viewer"]');
      await close.fire('click');
      assert.equal(viewer.open, false);
      assert.ok(!ui.document.getElementById('codetree-file-workspace'));
      assert.equal(ui.app.view.toastBox.textContent, '');
    });
  }
}
