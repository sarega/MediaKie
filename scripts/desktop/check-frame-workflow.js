(async () => {
  const step = window.mkPass;
  const wait = async (pred, message) => {
    for (let i = 0; i < 300; i++) {
      const value = await pred();
      if (value) return value;
      await new Promise((r) => setTimeout(r, 50));
    }
    const buttons = [...document.querySelectorAll('button:not(:disabled)')]
      .filter((b) => b.getClientRects().length)
      .slice(0, 26)
      .map((b) => b.getAttribute('aria-label') || b.title || b.textContent.trim());
    throw Error('missing ' + message + ' ' + location.hash + ' ' + buttons.join(' ').slice(0, 450));
  };
  const assert = (v, why) => {
    if (!v) throw Error(why);
  };
  const json = async (p) => {
    const res = await fetch(p);
    const obj = await res.json();
    if (!res.ok) throw Error(p + ' ' + obj.error);
    return obj;
  };
  const btn = (name, root = document) =>
    [...root.querySelectorAll('button:not(:disabled)')].find(
      (b) =>
        b.getClientRects().length && [b.textContent.trim(), b.getAttribute('aria-label'), b.title].includes(name),
    );
  const click = async (name, root = document) => {
    (await wait(() => btn(name, root), name)).click();
    await new Promise((r) => setTimeout(r, 90));
  };
  const project = '/api/projects/default';
  const projectLibrary = () => json(project + '/production');
  const msg = {};
  const report = (text) => (document.title = 'MK_TEST ' + text);
  try {
    assert(window.__MEDIAKIE_DESKTOP__, 'Expected native shell');
    const version = (await json('/api/app-version')).version;
    assert(version === window.mkVersion, 'Runtime version ' + version);
    const originals = await projectLibrary();
    const put = async (path, data) => {
      const res = await fetch(path, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      if (!res.ok) throw Error('PUT failed ' + path + ' ' + res.status + ' ' + (await res.text()).slice(0, 150));
      return await res.json();
    };
    const set = async (label, value) => {
      const field = await wait(() => document.querySelector('[aria-label="' + label + '"]'), label);
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value').set.call(field, value);
      field.dispatchEvent(new Event(field.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 150));
    };
    const resolution = () => document.querySelector('[aria-label="Resolution"]')?.value;
    // Let WebKit and the local server render and archive the real frames. Intercept
    // public uploads and generation at the transport boundary, before any paid call.
    const wire = [],
      urls = [];
    const originalFetch = window.fetch.bind(window);
    window.fetch = async (url, init) => {
      const p = String(url);
      if (/^https?:/.test(p) && new URL(p).origin !== location.origin) throw Error('Unexpected external request');
      if (window.mkHybrid && /^\/api\/uploads\/(wan3|happywan|pixverse7)\/video$/.test(p)) {
        const file=init?.body;
        assert(file instanceof Blob && file.type==='video/mp4' && file.size>1000, 'No prepared MP4');
        urls.push('video/mp4');
        return Response.json({url:'https://mock.invalid/'+urls.length+'.mp4'});
      }
      const binaryFrame = /^\/api\/uploads\/(wan3|happywan|pixverse7)\/image$/.test(p);
      if (binaryFrame || p === '/api/upload-temp') {
        // Wan sends the PNG bytes directly. Keep the same byte comparison
        // with the captured frame as for the base64 upload path.
        const text = binaryFrame ? await new Promise((resolve,reject) => {
          const file=init?.body;
          if (!(file instanceof Blob) || !file.size || !file.type.startsWith('image/')) throw Error('Image file required');
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = () => reject(reader.error);
          reader.readAsDataURL(file);
        }) : JSON.parse(init.body).dataUrl;
        if (!text.startsWith('data:image/')) throw Error('Image required');
        urls.push(text);
        return Response.json({ url: 'https://mock.invalid/' + urls.length + '.png' });
      }
      if (p.startsWith('/api/uploads/')||p.startsWith('/api/providers/')) throw Error('Unexpected upload in frame test');
      if (p === '/api/generation/estimate') return Response.json({ provider: 'kie' });
      if (p === '/api/generation/jobs' && init?.method === 'POST') {
        const job = JSON.parse(init.body);
        wire.push(job);
        return Response.json({
          provider: 'kie',
          status: 'queued',
          id: 'mock-' + wire.length,
          logicalModel: job.logicalModel,
        });
      }
      if (p.startsWith('/api/generation/jobs/mock-')) {
        if(window.mkOfflineStory){
          const id=Number(p.split('-').pop());
          const video=[5,7].includes(id);
          return Response.json({status:'completed',outputs:['/library/fixture-'+id+(video?'.mp4':'.png')]});
        }
        const name = window.mkReferences || window.mkHybrid ? 'prior.mp4' : ['', 'opening.png', 'prior.mp4', 'later.mp4'][Number(p.split('-').pop())];
        return Response.json({ status: 'completed', outputs: ['/library/' + name] });
      }
      if (p.endsWith('/library/save-url')) return Response.json({ url: JSON.parse(init.body).url });
      if (p.includes('credits')) return Response.json({ credits: 9999 });
      if (p.startsWith('/api/generation/') && init?.method === 'POST') throw Error('No provider access');
      return originalFetch(url, init);
    };
    const current = originals.assets.find((a) => a.kind === 'video');
    const still = originals.assets.find((a) => a.kind === 'image');
    if (window.mkCamera) {
      const detail=await window.mkCamera({step,project,originals,current,projectLibrary,wait,assert,btn,click,put});
      assert(!wire.length&&!urls.length,'Unexpected generation or upload');
      report('DONE NATIVE_CAMERA '+step+' '+version+' '+detail);
      return;
    }
    if (window.mkHybrid) {
      await window.mkHybrid({step,project,originals,still,current,projectLibrary,wait,assert,btn,click,put,set,wire,urls});
      report('DONE NATIVE_HYBRID '+step+' '+version+' '+wire.length+' local jobs');
      return;
    }
    if (window.mkReferences) {
      await window.mkReferences({ step, project, originals, still, current, projectLibrary, wait, assert, btn, click, put, set, wire, urls });
      report('DONE NATIVE_REFERENCES ' + step + ' ' + version);
      return;
    }
    if (step === 1) {
      const studio = {
        brief: 'A weary traveler returns to the pier.',
        look: 'dusk',
        defaultReferenceAssetIds: [],
        scenes: [],
        shots: [],
        sequence: {
          fps: 24,
          ratio: '16:9',
          resolution: '1080p',
          clips: [
            { id: 'a', assetId: current.id, volume: 1, start: 0.25, end: 1.75, scale: 1.2 },
            { id: 'b', assetId: still.id, volume: 1, start: 0, end: 3, offset: 2.5 },
          ],
          audio: [],
        },
      };
      await put(project + '/studio', { revision: originals.revision, studio });
    }
    await put('/api/prompt-enhancer/config', {
      engine: 'local',
      localBaseUrl: 'http://127.0.0.1:' + window.mkLLM + '/v1',
      localModel: 'mk-test',
    });
    location.hash = '#workspace=Studio';
    await wait(() => document.querySelector('[data-workspace="Production"]:not([hidden])'), 'Studio');
    location.hash = '#workspace=Video%20Editor';
    await wait(() => btn('Browse timeline assets'), 'Timeline');
    const clip = await wait(() => document.querySelector('[data-testid="timeline-clip"]'), 'V1');
    if (step === 1) {
      await click('Preview Long take');
      const vid = await wait(
        () => document.querySelector('[data-testid="library-source-preview"] video'),
        'movie',
      );
      vid.currentTime = 0.8;
      await wait(() => vid.readyState >= 2 && !vid.seeking, 'Source video ready');
      await click('Frame to Prompt');
      await wait(() => btn('Analyze frame'), 'Video ready');
      assert(document.querySelector('[aria-label="Vision model"]').value === 'local', 'Expected mock server');
      await click('Analyze frame');
      await wait(
        () => document.querySelector('[aria-label="Editable frame prompt"]')?.value?.includes('opens the door'),
        'Returned source prompt',
      );
      msg.source = true;
      await click('Close Frame to Prompt');
      await click('Back to timeline');
      clip.click();
      await click('Frame to Prompt');
      await wait(() => btn('Analyze frame'), 'Edited frame ready');
      assert(document.querySelector('[aria-label="Vision model"]').value === 'local', 'Expected local');
      await set('Shot direction', 'before');
      await set('Director’s notes', 'เปิดประตูบ้าน');
      await click('Analyze frame');
      await wait(
        () => document.querySelector('[aria-label="Editable frame prompt"]')?.value?.includes('opens the door'),
        'Returned edited frame',
      );
      await click('Save prompt');
      await click('Use in AI Gen');
      await wait(
        () => document.querySelector('[data-testid="adjacent-shot"] img')?.naturalWidth > 0,
        'Edited first frame',
      );
      msg.before = document.querySelector('[data-testid="adjacent-shot"] img').naturalWidth;
      assert(
        document.querySelector('[aria-label="Earlier image prompt"]').value.includes('opens the door'),
        'Before prompt',
      );
      await set('Resolution', '480p');
      await wait(() => resolution() === '480p', '480p');
      const first = document.querySelector('[data-testid="adjacent-shot"] img');
      const readImageURL = async (url) => {
        const blob = await (await fetch(url)).blob();
        return await new Promise((r) => {
          const reader = new FileReader();
          reader.onload = () => r(reader.result);
          reader.readAsDataURL(blob);
        });
      };
      const firstData = await readImageURL(first.src);
      document.querySelector('[data-testid="generate-earlier-image"]').click();
      const queue = async (len) => {
        for (let i = 0; i < 235; i++) {
          if (wire.length === len) return;
          const failure = document.querySelector('[data-testid="timeline-gen-job-card"] .text-red-300');
          if (failure) throw Error(failure.innerText);
          await new Promise((r) => setTimeout(r, 50));
        }
        throw Error(
          'Job submission missing ' +
            len +
            ' ' +
            document.querySelector('[data-testid="timeline-ai-gen-panel"]')?.innerText?.slice(-480),
        );
      };
      await queue(1);
      assert(
        wire[0].input.image_input?.[0] === 'https://mock.invalid/1.png' && firstData === urls[0],
        'Wrong reference for earlier image',
      );
      await click('Use as first frame');
      await set('Timeline generation prompt', 'Walk through the door in a smooth tracking shot.');
      await click('Generate Before video');
      await queue(2);
      assert(
        wire[1].input.first_frame_url === 'https://mock.invalid/2.png' &&
          wire[1].input.last_frame_url === 'https://mock.invalid/3.png' &&
          firstData === urls[2] &&
          urls[1] !== urls[2] &&
          wire[1].input.resolution === '480p',
        'Before frames or resolution',
      );
      await wait(
        () => btn('Preview', document.querySelector('[data-testid="timeline-gen-job-card"]')),
        'Open result',
      );
      assert(document.querySelectorAll('[data-testid="timeline-clip"]').length === 2, 'Unexpected auto insert');
      await click('Preview', document.querySelector('[data-testid="timeline-gen-job-card"]'));
      const review = await wait(() => document.querySelector('[aria-label="Asset details"]'), 'Review');
      await click('Insert Before', review);
      await wait(() => document.querySelectorAll('[data-testid="timeline-clip"]').length === 3, 'Insert Before');
      await click('Undo');
      await wait(() => document.querySelectorAll('[data-testid="timeline-clip"]').length === 2, 'Undo');
      await click('Toggle AI Generate panel');
      await click('After');
      await set('Anchor shot', 'a');
      await wait(
        () => document.querySelector('[data-testid="adjacent-shot"] img')?.naturalWidth > 0,
        'Edited last frame',
      );
      msg.after = document.querySelector('[data-testid="adjacent-shot"] img').naturalWidth;
      const tailData = await readImageURL(document.querySelector('[data-testid="adjacent-shot"] img').src);
      assert(tailData !== firstData, 'Wrong frame at tail');
      await set('Timeline generation prompt', 'Continue through the garden.');
      await click('Generate After video');
      await queue(3);
      assert(
        wire[2].input.first_frame_url === 'https://mock.invalid/4.png' &&
          !wire[2].input.last_frame_url &&
          tailData === urls[3] &&
          wire[2].input.resolution === '480p',
        'Wrong After input',
      );
      await wait(() => btn('Insert After'), 'Insert After');
      msg.jobs = wire.map((job) => job.logicalModel);
      msg.uploads = urls.length;
      assert(msg.before === 1920 && msg.after === 1920, 'Timeline raster');
      const data = await wait(async () => {
        let v = await projectLibrary();
        return v.studio?.promptAssets?.length === 1 && v;
      }, 'Prompt saved');
      assert(
        data.studio.sequence.clips.length === 2 && data.studio.sequence.resolution === '1080p',
        'Source edit changed',
      );
    } else {
      assert(originals.studio?.promptAssets?.length === 1, 'Persistent prompt');
      assert(originals.studio?.sequence?.clips?.length === 2, 'Unexpected insert');
      await click('Toggle AI Generate panel');
      msg.reopen = await wait(() => resolution(), 'Restored choice');
      assert(msg.reopen === '480p', 'Lost size, got ' + msg.reopen);
      await click('Fill Gap');
      assert(resolution() === '480p', 'Fit gap choice');
      await click('Before');
      assert(resolution() === '480p', 'Before choice');
      msg.timeline = originals.studio.sequence.resolution;
    }
    report('DONE NATIVE_FRAME ' + step + ' ' + version + ' ' + JSON.stringify(msg));
  } catch (e) {
    report('FAIL NATIVE_FRAME ' + step + ' ' + String(e) + ' ' + (e.stack || '').slice(0, 240));
  }
})();
