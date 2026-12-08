// Run with: node --test tests/preview.test.mjs (requires local Chrome).
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import test from 'node:test';

const pageUrl = new URL('../index.html', import.meta.url).href;
const screenshotPath = process.env.PREVIEW_SCREENSHOT;
const chrome = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

test('language switching preserves the preview layout, signup and analytics', { timeout: 30000 }, async () => {
  const profile = await mkdtemp(join(tmpdir(), 'versalo-chrome-'));
  const process = spawn(chrome, ['--headless=new', '--disable-gpu', '--no-first-run',
    '--no-default-browser-check', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'],
  { stdio: 'ignore' });
  let socket;
  try {
    let port;
    for (let attempt = 0; attempt < 100; attempt++) {
      try { port = (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]; break; }
      catch { await delay(100); }
    }
    assert.ok(port, 'Chrome must start');
    const tabs = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    socket = new WebSocket(tabs.find(tab => tab.type === 'page').webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
    let id = 0;
    const pending = new Map();
    const errors = [];
    const requests = [];
    socket.onmessage = event => {
      const message = JSON.parse(event.data);
      if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails);
      if (message.method === 'Network.requestWillBeSent') requests.push(message.params.request.url);
      if (message.id) {
        const task = pending.get(message.id);
        pending.delete(message.id);
        if (message.error) task.reject(new Error(message.error.message));
        else task.resolve(message.result);
      }
    };
    const send = (method, params = {}) => new Promise((resolve, reject) => {
      const messageId = ++id;
      pending.set(messageId, { resolve, reject });
      socket.send(JSON.stringify({ id: messageId, method, params }));
    });
    const evaluate = async expression => {
      const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      assert.equal(result.exceptionDetails, undefined, 'Browser evaluation must succeed');
      return result.result.value;
    };
    await send('Runtime.enable');
    await send('Network.enable');
    await send('Page.enable');
    for (const width of [1440, 390]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height: 844, deviceScaleFactor: 1, mobile: width === 390 });
      await send('Page.navigate', { url: pageUrl });
      for (let attempt = 0; attempt < 100; attempt++) {
        if (await evaluate(`location.href === ${JSON.stringify(pageUrl)} && document.readyState === 'complete'`)) break;
        await delay(50);
      }
      const expected = [
        ['Spanish', 'es', 'El bolso de todos los días', 'Añadir al carrito', 'Español · ES'],
        ['German', 'de', 'Die Alltagstasche', 'In den Warenkorb', 'Deutsch · DE'],
        ['French', 'fr', 'Le sac du quotidien', 'Ajouter au panier', 'Français · FR'],
      ];
      assert.equal(await evaluate(`document.querySelector('.language-list button[aria-pressed="true"]')?.textContent.includes('French')`), true, 'French is initially selected');
      for (const [language, code, name, cart, label] of expected) {
        await evaluate(`Array.from(document.querySelectorAll('.language-list button')).find(button => button.textContent.includes(${JSON.stringify(language)})).click()`);
        const state = await evaluate(`(() => {
          const selected = document.querySelectorAll('.language-list button[aria-pressed="true"]');
          const active = selected[0];
          const inactive = document.querySelector('.language-list button[aria-pressed="false"]');
          const product = document.querySelector('.product-name');
          return { name: product.textContent, lang: product.closest('[lang]').lang,
            cart: document.querySelector('.mock-button').textContent,
            label: document.querySelector('.mock-top > span').textContent,
            selected: selected.length, active: active.textContent,
            distinguished: getComputedStyle(active).backgroundColor !== getComputedStyle(inactive).backgroundColor,
            width: innerWidth, overflow: document.documentElement.scrollWidth > innerWidth,
            clipped: [...document.querySelectorAll('.preview button, .product-name, .mock-button, .mock-top')].some(el => el.scrollWidth > el.clientWidth),
            analytics: window.dataLayer };
        })()`);
        assert.equal(state.name, name);
        assert.equal(state.lang, code);
        assert.equal(state.cart, cart);
        assert.equal(state.label, label);
        assert.equal(state.selected, 1);
        assert.ok(state.active.includes(language));
        assert.ok(state.distinguished, 'Active language has visible styling');
        assert.equal(state.width, width);
        assert.equal(state.overflow, false);
        assert.equal(state.clipped, false);
        assert.deepEqual(state.analytics, [], 'Language changes must not emit lead events');
      }
      if (width === 390 && screenshotPath) {
        const screenshot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
        await writeFile(screenshotPath, Buffer.from(screenshot.data, 'base64'));
      }
      await evaluate(`document.querySelectorAll('.language-list button')[1].focus()`);
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
      assert.equal(await evaluate(`document.querySelector('.product-name').closest('[lang]').lang`), 'es', 'Keyboard activation switches language');
      await evaluate(`document.querySelector('#signup-form button').click()`);
      assert.equal(await evaluate(`document.activeElement.id`), 'name');
      assert.deepEqual(await evaluate('window.dataLayer'), []);
      await evaluate(`document.querySelector('#name').value = 'Demo'; document.querySelector('#email').value = 'invalid'; document.querySelector('#signup-form button').click()`);
      assert.equal(await evaluate('document.activeElement.id'), 'email');
      await evaluate(`document.querySelector('#email').value = 'demo@example.com'; document.querySelector('#signup-form button').click()`);
      assert.equal(await evaluate(`document.querySelector('#success-message').hidden`), false);
      await evaluate(`document.querySelector('#signup-form').requestSubmit()`);
      assert.deepEqual(await evaluate('window.dataLayer'), [{ event: 'generate_lead', plan: 'starter' }]);
      console.log(`Passed all three languages, keyboard, layout and signup at ${width}px`);
    }
    assert.deepEqual(errors, [], 'No browser script errors');
    assert.deepEqual(requests.filter(url => /^https?:/.test(url)), [], 'No external requests');
  } finally {
    socket?.close();
    if (process.exitCode === null && process.signalCode === null) {
      const exited = new Promise(resolve => process.once('exit', resolve));
      process.kill();
      await exited;
    }
    await rm(profile, { recursive: true, force: true });
  }
});
