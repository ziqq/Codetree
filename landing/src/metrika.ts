/*
 * https://github.com/ziqq/Codetree
 * Copyright (C) 2026 Anton Ustinoff
 * https://github.com/ziqq/Codetree/blob/main/LICENSE
 *
 * Yandex Metrika page views and Chrome Web Store clicks on the public landing site.
 */

const counterID = 114824811;
const queue: unknown[][] = [];

/** Buffers one call for the tag as it loads. */
function enqueue(...args: unknown[]) {
  queue.push(args);
}

const site = window as Window & {ym?: typeof enqueue};

/** Queues commands until the asynchronous tag takes over window.ym. */
function initializeMetrika() {
  if (site.ym) return;
  site.ym = Object.assign(enqueue, {a: queue, l: Date.now()});
  site.ym(counterID, 'init', {webvisor: false, clickmap: false, ecommerce: false, trackLinks: false});

  const tag = document.createElement('script');
  tag.async = true;
  tag.src = `https://mc.yandex.ru/metrika/tag.js?id=${counterID}`;
  document.head.append(tag);
}

/** Records activation of the store link while leaving navigation to the browser. */
function trackStoreClick(event: MouseEvent) {
  if (event.type === 'auxclick' && event.button !== 1) return;
  if (event.target instanceof Element && event.target.closest('a[data-metrika-store]'))
    site.ym?.(counterID, 'reachGoal', 'chrome_web_store_click');
}

if (location.origin === 'https://codetree.ustinoff.dev') {
  initializeMetrika();
  document.addEventListener('click', trackStoreClick);
  document.addEventListener('auxclick', trackStoreClick);
}
