// Injected by the isolated desktop UI check. This runs only in smoke mode.
(async () => {
  const report = (text) => { document.title = `MK_TEST ${text}`; };
  const wait = async (predicate, label, ms = 10000) => {
    const end = performance.now() + ms;
    while (performance.now() < end) {
      const result = await predicate();
      if (result) return result;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    throw Error(`Timed out: ${label}`);
  };
  const project = window.mkUiProject;
  const stage = window.mkUiStage;
  const name = 'Desktop UI QA edit';
  const draftName = 'Recovered desktop draft';
  if (stage === 4 || stage === 5) {
    const realFetch = window.fetch.bind(window);
    window.fetch = (input, options) => options?.method === 'PUT' && String(input).endsWith('/studio')
      ? Promise.reject(Error('Simulated offline save for draft QA'))
      : realFetch(input, options);
  }
  const production = async () => {
    const res = await fetch(`/api/projects/${encodeURIComponent(project)}/production`);
    if (!res.ok) throw Error(`Production ${res.status}`);
    return res.json();
  };
  const menu = () => document.querySelector('button[title="Switch, create, or rename editing timeline"]');
  const timeline = () => document.querySelector('[aria-label="Visual timeline"]');
  const clips = n => timeline()?.textContent?.includes(`${n} clips`);
  try {
    location.hash = '#workspace=Video%20Editor';
    const selected = await wait(() => document.querySelector('select[aria-label="Current project"]'), 'project picker');
    await wait(() => [...selected.options].some(option => option.value === project), 'copied project in picker');
    if (selected.value !== project) {
      localStorage.setItem('kie_current_project_id', project);
      location.reload();
      return;
    }
    await wait(() => selected.value === project && menu() && timeline(), 'copied project editor');
    if (stage === 1) {
      const before = await production();
      await wait(() => clips(before.studio.sequence.clips.length), 'original timeline');
      menu().click();
      const create = await wait(() => [...document.querySelectorAll('button')].find(b => b.textContent?.trim() === '+ New edit'), 'New edit');
      create.click();
      const dialog = await wait(() => document.querySelector('dialog[open][aria-label="New Edit session"]'), 'new session dialog');
      const input = dialog.querySelector('input[aria-label="Session name"]');
      input.value = name;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      [...dialog.querySelectorAll('button')].find(b => b.textContent?.trim() === 'Create').click();
      await wait(() => menu()?.textContent?.includes(name) && clips(0), 'empty new session');
      const saved = await wait(async () => {
        const data = await production();
        return data.studio.activeSequence?.name === name && data.studio.sequence.clips.length === 0 ? data : null;
      }, 'autosaved new session', 12000);
      if (saved.studio.savedSequences?.find(s => s.id === 'main')?.sequence.clips.length !== before.studio.sequence.clips.length)
        throw Error('Original clips not retained');
      report(`DONE stage1 clips=${before.studio.sequence.clips.length}`);
    } else if (stage === 2) {
      await wait(() => menu()?.textContent?.includes(name) && clips(0), 'reopened new session');
      menu().click();
      const select = await wait(() => document.querySelector('select[aria-label="Editing timeline"]'), 'session picker');
      if (![...select.options].some(option => option.value === 'main')) throw Error('Main edit option missing');
      select.value = 'main';
      select.dispatchEvent(new Event('change', { bubbles: true }));
      await wait(() => menu()?.textContent?.includes('Main edit') && clips(window.mkOriginalClips), 'restored main edit');
      await wait(async () => {
        const warning=document.querySelector('p[role="alert"]');
        if(warning)throw Error('Save warning '+warning.textContent.slice(0,140));
        return (await production()).studio.activeSequence?.id === 'main';
      }, 'autosaved main edit', 12000);
      report('DONE stage2');
    } else if (stage === 3) {
      await wait(() => menu()?.textContent?.includes('Main edit') && clips(window.mkOriginalClips), 'reopened main edit');
      const data = await production();
      if (data.studio.savedSequences?.find(s => s.name === name)?.sequence.clips.length !== 0)
        throw Error('Empty session missing after restart');
      report('DONE stage3');
    } else if (stage === 4) {
      await wait(() => menu()?.textContent?.includes('Main edit'), 'main edit before draft');
      menu().click();
      const rename = await wait(() => [...document.querySelectorAll('button')].find(b => b.textContent?.trim() === 'Rename session'), 'rename action');
      rename.click();
      const dialog = await wait(() => document.querySelector('dialog[open][aria-label="Rename session"]'), 'rename dialog');
      const input = dialog.querySelector('input[aria-label="Session name"]');
      input.value = draftName;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      [...dialog.querySelectorAll('button')].find(b => b.textContent?.trim() === 'Rename').click();
      await wait(() => menu()?.textContent?.includes(draftName), 'renamed session in UI');
      await wait(() => {
        const raw = localStorage.getItem(`mediakie-studio-draft:${project}`);
        return raw && JSON.parse(raw).studio?.activeSequence?.name === draftName;
      }, 'app wrote unsaved draft');
      await wait(() => document.body.textContent?.includes('Not saved · draft retained'), 'failed save retained draft', 12000);
      if ((await production()).studio.activeSequence?.name !== 'Main edit') throw Error('Draft reached project file');
      report('DONE stage4');
    } else if (stage === 5) {
      await wait(() => menu()?.textContent?.includes(draftName), 'draft restored after app restart');
      const data = await production();
      if (data.studio.activeSequence.name !== 'Main edit') throw Error('Draft was already saved');
      localStorage.removeItem(`mediakie-studio-draft:${project}`);
      report('DONE stage5');
    } else throw Error('Unknown stage');
  } catch (error) {
    report(`FAIL stage${stage}: ${error.message || error}`);
  }
})();
