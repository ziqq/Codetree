/*
 * https://github.com/ziqq/Codetree
 * Copyright (C) 2026 Anton Ustinoff
 * https://github.com/ziqq/Codetree/blob/main/LICENSE
 *
 * Bundles the content factories with the same generated icon data as the shipped extension.
 */

import {build} from 'esbuild';
import {existsSync} from 'node:fs';
import {fileIconsModule} from '../../scripts/file-icons.mjs';
import {root} from '../../scripts/build.mjs';

/** One reactive runtime shared by every factory and assertion in the fixture. */
export const source = `
export * from './src/content/reactive.js';
export * from './src/content/reactive-dom.js';
export * from './src/content/state.js';
export * from './src/content/sidebar/view.js';
export * from './src/content/sidebar/tree.js';
export * from './src/content/sidebar/branches.js';
export * from './src/content/sidebar/files.js';
export * from './src/content/sidebar/pulls.js';
export * from './src/content/sidebar/bookmarks.js';
export * from './src/content/sidebar/render.js';
export * from './src/content/navigation.js';
export * from './src/content/native/header-buttons.js';
export * from './src/content/viewer/viewer.js';
export * from './src/shared/tree.js';
`;

/** Builds a browser-compatible module without altering source files or runtime dependencies. */
export async function bundle({quickOpen = false, compare = false, mount = false} = {}) {
  const result = await build({
    stdin: {
      contents:
        source +
        (compare && existsSync(new URL('../../src/content/sidebar/compare.js', import.meta.url))
          ? "export * from './src/content/sidebar/compare.js';"
          : '') +
        (quickOpen ? "export * from './src/content/quick-open.js';" : '') +
        (mount ? "export {mount} from './src/content/app.js';" : ''),
      resolveDir: root,
    },
    bundle: true,
    write: false,
    format: 'esm',
    target: 'chrome140',
    plugins: [
      {
        name: 'fixture-icons',
        setup(builder) {
          builder.onResolve({filter: /^virtual:file-icons$/}, () => ({path: 'icons', namespace: 'fixture'}));
          builder.onLoad({filter: /.*/, namespace: 'fixture'}, () => ({contents: fileIconsModule(), loader: 'js'}));
          builder.onResolve({filter: /^virtual:page-styles$/}, () => ({path: 'styles', namespace: 'fixture-styles'}));
          builder.onLoad({filter: /.*/, namespace: 'fixture-styles'}, () => ({contents: "export default ''"}));
        },
      },
    ],
  });
  return result.outputFiles[0].text;
}
