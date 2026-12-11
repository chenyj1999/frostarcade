import { spawn } from 'node:child_process';
import { access, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';

const origin = 'http://frostarcade.test';
const site = new URL('../../../../', import.meta.url);
const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript',
  '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };

export async function withChrome(run, { strict = false } = {}) {
  const executable = process.env.CHOP_CHROME ??
    'C:/Program Files/Google/Chrome/Application/chrome.exe';
  try {
    await access(executable);
  } catch (error) {
    if (error.code !== 'ENOENT' || strict) throw error;
    console.warn('Chrome unavailable. Browser checks skipped.');
    return;
  }
  const profile = await mkdtemp(join(tmpdir(), 'chop-cdp-'));
  const child = spawn(executable, [
    '--headless=new', '--remote-debugging-pipe', '--user-data-dir=' + profile, '--no-startup-window',
    '--disable-background-networking', '--disable-component-update', '--disable-extensions',
    '--no-first-run', '--disable-sync', '--mute-audio', '--host-resolver-rules=MAP * ~NOTFOUND',
    '--no-default-browser-check', '--disable-domain-reliability', '--disable-default-apps'
  ], { stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'], windowsHide: true });
  const pending = new Map(), listeners = new Map();
  let serial = 0, buffer = '', stderr = '', failure;
  const stopped = new Promise(resolve => child.once('close', resolve));
  function abort(error) {
    failure ??= error;
    for (const request of pending.values()) request.reject(failure);
  }
  child.on('error', abort);
  child.on('exit', code => abort(new Error(`Chrome exited ${code}: ${stderr}`)));
  child.stdio[3].on('error', abort);
  child.stderr.setEncoding('utf8').on('data', data => { stderr = (stderr + data).slice(-3000); });
  child.stdio[4].setEncoding('utf8').on('data', data => {
    buffer += data;
    let end;
    while ((end = buffer.indexOf('\0')) >= 0) {
      const message = JSON.parse(buffer.slice(0, end));
      buffer = buffer.slice(end + 1);
      const request = pending.get(message.id);
      if (request) {
        if (message.error) request.reject(new Error(message.error.message));
        else request.resolve(message.result);
        pending.delete(message.id);
      }
      listeners.get(message.sessionId)?.(message.method, message.params);
    }
  });
  async function send(method, params = {}, sessionId) {
    if (failure) throw failure;
    const id = ++serial;
    let timer;
    try {
      return await new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        timer = setTimeout(() => reject(new Error(`CDP timeout for ${method}: ${stderr}`)), 18000);
        child.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + '\0');
      });
    } finally {
      clearTimeout(timer);
      pending.delete(id);
    }
  }

  async function open(width, height, mobile, { path = '/games/chop/index.html', init } = {}) {
    const { browserContextId } = await send('Target.createBrowserContext');
    const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const call = (method, params) => send(method, params, sessionId);
    const errors = [];
    let loaded = Promise.withResolvers();
    listeners.set(sessionId, (method, event) => {
      if (method === 'Runtime.exceptionThrown') {
        errors.push(event.exceptionDetails.exception?.description ?? event.exceptionDetails.text);
      }
      if (method === 'Log.entryAdded' && event.entry.level === 'error') errors.push(event.entry.text);
      if (method === 'Runtime.consoleAPICalled' && event.type === 'error') {
        errors.push(event.args.map(argument => argument.value ?? argument.description).join(' '));
      }
      if (method === 'Page.loadEventFired') loaded.resolve();
      if (method !== 'Fetch.requestPaused') return;
      void fulfill(event).catch(error => {
        errors.push(error.message);
        loaded.reject(error);
      });
    });

    // Serve the production files over a synthetic HTTP origin. No socket or Internet access.
    async function fulfill({ requestId, request }) {
      const url = new URL(request.url);
      if (url.origin !== origin) {
        errors.push('Unexpected external resource: ' + url.href);
        await call('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' });
        return;
      }
      const path = url.pathname === '/' ? '/index.html' : url.pathname;
      if (!/^\/[a-zA-Z0-9_./-]+$/.test(path) || path.split('/').includes('..')) {
        throw new Error('Unexpected resource path ' + path);
      }
      const file = new URL('.' + path, site);
      const body = path === '/favicon.ico' ? Buffer.alloc(0) : await readFile(file);
      const contentType = types[extname(path)] ?? 'application/octet-stream';
      await call('Fetch.fulfillRequest', {
        requestId, responseCode: path === '/favicon.ico' ? 204 : 200,
        responseHeaders: [{ name: 'Content-Type', value: contentType }], body: body.toString('base64')
      });
    }

    for (const domain of ['Page', 'Runtime', 'Log', 'Fetch']) await call(domain + '.enable');
    await call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: mobile ? 2 : 1, mobile });
    await call('Emulation.setTouchEmulationEnabled', { enabled: mobile });
    if (init) await call('Page.addScriptToEvaluateOnNewDocument', { source: init });
    const nav = await call('Page.navigate', { url: origin + path });
    if (nav.errorText) throw new Error(nav.errorText);
    async function waitForLoad() {
      let timer;
      try {
        await Promise.race([loaded.promise, new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error('Page load timed out: ' + path)), 10000);
        })]);
      } finally { clearTimeout(timer); }
    }
    await waitForLoad();
    return {
      call, errors,
      async evaluate(expression) {
        const response = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
        if (response.exceptionDetails) {
          throw new Error(response.exceptionDetails.exception?.description ?? response.exceptionDetails.text);
        }
        return response.result.value;
      },
      async navigateAfter(action) {
        loaded=Promise.withResolvers();
        await action();
        await waitForLoad();
      },
      async close() {
        listeners.delete(sessionId);
        await send('Target.disposeBrowserContext', { browserContextId });
      }
    };
  }

  try {
    await send('Browser.getVersion');
    await run(open);
  } finally {
    child.kill();
    await stopped;
    await rm(profile, { recursive: true, force: true, maxRetries: 4, retryDelay: 250 });
  }
}
