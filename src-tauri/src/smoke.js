window.addEventListener('load', async () => {
  const report = (text) => (document.title = 'MK_TEST ' + text);
  try {
    if (location.pathname !== '/' || !(await fetch('/api/projects')).ok) return report('FAIL startup');
    for (let i = 0; i < 100 && !document.querySelector('#root button'); i++)
      await new Promise((r) => setTimeout(r, 100));
    if (!document.querySelector('#root button')) return report('FAIL interface');
    const test = await fetch('/benchmark.js');
    if (!test.headers.get('content-type')?.includes('javascript')) return report('DONE app');
    report('READY app');
    const script = document.createElement('script');
    script.src = '/benchmark.js';
    document.body.append(script);
  } catch {
    report('FAIL smoke');
  }
});
