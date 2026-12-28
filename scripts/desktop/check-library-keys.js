// WebKit runs normal navigation for trusted AppKit events. dispatchEvent cannot reproduce that.
void (async () => {
  const send = value => window.webkit.messageHandlers.qa.postMessage(value);
  const wait = async (get, why) => {
    send('STEP ' + why);
    // Offscreen WebKit can throttle timers to one tick per second.
    const deadline = Date.now() + 7500;
    while (Date.now() < deadline) {
      const value = get();
      if (value) return value;
      await new Promise(resolve => setTimeout(resolve, 60));
    }
    throw Error(why + ' ' + location.hash);
  };
  const check = (ok, reason) => { if (!ok) throw Error(reason); };
  try {
    location.hash = '#workspace=Studio';
    await wait(() => document.querySelector('[data-workspace="Production"]:not([hidden])'), 'initial studio');
    location.hash = '#workspace=Video%20Editor';
    const bin = await wait(() => document.querySelector('[data-testid="editor-library-panel"] ul button[aria-label^="Preview "]'), 'bin');
    check(bin.getAttribute('aria-label') === 'Preview Long take', 'Newest item is not first in the bin');
    bin.click();
    const prompt = await wait(() => document.querySelector('[aria-label="Source details"] textarea[readonly]'), 'prompt');
    const movie = await wait(() => document.querySelector('[data-testid="library-source-preview"] video'), 'movie');
    const search = await wait(() => document.querySelector('[aria-label="Search project library"]'), 'search');
    const press = async (element, type, editable = false, sourcePreview = true) => {
      element.focus();
      check(document.activeElement === element, 'Cannot focus ' + element.tagName);
      let key;
      window.addEventListener('keydown', event => { key = event; }, {capture: true, once: true});
      send(type);
      await wait(() => key, 'Missing native ' + type);
      await new Promise(resolve => setTimeout(resolve, 150));
      check(location.hash === '#workspace=Video%20Editor' && (!sourcePreview || (prompt.isConnected && movie.isConnected)),
        type + ' left Video Editor while focused on ' + element.tagName);
      check(key.isTrusted && key.key === type && key.target === element, 'Unexpected WebKit event');
      check(key.defaultPrevented === !editable, 'Unexpected handling of ' + type + ' in ' + element.tagName);
    };
    await press(prompt, 'Backspace');
    await press(movie, 'Backspace');
    await press(bin, 'Backspace');
    await press(prompt, 'Delete');
    const type = position => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(search, 'Long');
      search.dispatchEvent(new Event('input', {bubbles:true}));
      search.setSelectionRange(position, position);
    };
    search.focus();
    type(4);
    await press(search, 'Backspace', true);
    check(search.value === 'Lon', 'Search Backspace did not remove a character');
    type(0);
    await press(search, 'Delete', true);
    check(search.value === 'ong', 'Search forward Delete did not remove a character');
    check(prompt.value === 'Long take', 'Original prompt changed');
    const button = label => [...document.querySelectorAll('button')].find(b => b.textContent.trim() === label && b.getClientRects().length);
    (await wait(() => button('Shooting'), 'Shooting')).click();
    const header = () => document.querySelector('[data-testid="reference-track-label"]');
    (await wait(() => button('+ Reference track'), 'Add reference')).click();
    for (const type of ['Backspace', 'Delete']) {
      const h = await wait(header, 'Reference track before ' + type);
      h.click();
      await wait(() => h.getAttribute('aria-pressed') === 'true', 'Track selection');
      await press(h, type, false, false);
      await wait(() => !header(), 'Reference track remained after ' + type);
      (await wait(() => document.querySelector('button[aria-label="Undo"]:not(:disabled)'), 'Undo track removal')).click();
      await wait(header, 'Reference track restore');
    }
    send('PASS Mac Delete and Forward Delete in WebKit. Preview and prompt retained, search editing, Shooting track removal and Undo work.');
  } catch (error) {
    send('FAIL ' + error);
  }
})();
