async function benchmark() {
  const json = async (path: string, options?: RequestInit) => {
    const response = await fetch(path, options);
    if (!response.ok) throw Error('Fixture HTTP ' + response.status);
    return response.json();
  };
  const { project } = await json('/api/projects', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Benchmark' }),
  });
  const api = '/api/projects/' + project.id;
  const { revision } = await json(api + '/production');
  let library = await json(api + '/assets/import', {
    method: 'POST',
    headers: { 'Content-Type': 'video/mp4', 'X-File-Name': 'fixture.mp4', 'X-Library-Revision': String(revision) },
    body: await (await fetch('/fixture.mp4')).blob(),
  });
  if ((window as any).expectNativeProxy) {
    library = await json(api + '/assets/import', {
      method: 'POST',
      headers: { 'Content-Type': 'audio/mp4', 'X-File-Name': 'preview-audio.m4a', 'X-Library-Revision': String(library.revision) },
      body: await (await fetch('/preview-audio.m4a')).blob(),
    });
  }
  // The editor fixture always starts from its video source.
  library.assets.sort((a: any, b: any) => Number(b.kind === 'video') - Number(a.kind === 'video'));
  (window as any).fixture = {
    direct: true,
    projectId: project.id,
    revision: library.revision,
    assets: library.assets,
    repeats: 20,
  };
  document.getElementById('root')!.remove();
  document.body.insertAdjacentHTML('afterbegin', '<div id="root" style="height:95vh"></div>');
  if ((window as any).filmstrip || (window as any).seam) {
    const imported = await (await import('./endurance')).motionAssets(api, library.revision, false);
    Object.assign((window as any).fixture, imported);
  }
  if ((window as any).guides) void (await import('./guides')).guides(api);
  else if ((window as any).seam) await import('./seam');
  else if ((window as any).endurance) void (await import('./endurance')).endurance(api, library.revision);
  else if ((window as any).mix) void (await import('./mix')).mixTest();
  else if ((window as any).movies.length) void (await import('./codecs')).codecs(api, library.revision);
  else if ((window as any).nativeTest) void (await import('./native')).nativeTest(library.assets[0].url);
  else await import('./measure');
  let part = 0;
  const timer = setInterval(() => {
    const m = (window as any).metrics;
    if (m.done) {
      const chunk = JSON.stringify(m).slice(part * 700, part * 700 + 700);
      document.title = 'MK_TEST ' + (chunk ? 'PART ' + part++ + ' ' + chunk : 'DONE app');
      if (!chunk) clearInterval(timer);
    } else
      document.title =
        'MK_TEST ' +
        (m.error
          ? 'FAIL ' + m.error
          : 'STEP ' +
            m.step +
            (m.samples.frameDelta?.length === 200 ? ' misses ' + m.samples.frameDelta.filter(Boolean).length : ''));
  }, 250);
}
benchmark().catch((e) => (document.title = 'MK_TEST FAIL ' + String(e)));
export {};
