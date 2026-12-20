// Tauri WebViews do not consistently support window.prompt / confirm.
export function workspaceDialog(title: string, message: string, action: string, initial?: string, dismiss = 'Cancel') {
  return new Promise<string | null>((resolve) => {
    const dialog = document.createElement('dialog');
    dialog.className = 'm-auto w-[min(92vw,420px)] rounded-2xl border border-neutral-700 bg-neutral-900 p-5 text-neutral-100 shadow-xl backdrop:bg-black/70';
    const form = document.createElement('form');
    form.className = 'space-y-4';
    const heading = document.createElement('h2');
    heading.className = 'text-lg font-semibold';
    heading.textContent = title;
    dialog.setAttribute('aria-label', title);
    const body = document.createElement('p');
    body.className = 'break-words text-sm text-neutral-300';
    body.textContent = message;
    form.append(heading, body);
    const input = document.createElement('input');
    if (initial !== undefined) {
      input.className = 'w-full rounded-lg border border-neutral-600 bg-neutral-950 p-2 text-sm';
      input.setAttribute('aria-label', 'Session name');
      input.value = initial;
      input.maxLength = 200;
      input.required = true;
      form.append(input);
    }
    const buttons = document.createElement('div');
    buttons.className = 'flex justify-end gap-2 text-sm';
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'rounded-lg border border-neutral-600 px-3 py-2';
    cancel.textContent = dismiss;
    cancel.onclick = () => dialog.close();
    const ok = document.createElement('button');
    ok.className = 'rounded-lg bg-violet-600 px-3 py-2 text-white hover:bg-violet-500';
    ok.textContent = action;
    buttons.append(cancel, ok);
    form.append(buttons);
    form.onsubmit = (e) => {
      e.preventDefault();
      if (initial === undefined || input.value.trim()) dialog.close('ok');
    };
    dialog.onclose = () => {
      dialog.remove();
      resolve(dialog.returnValue === 'ok' ? (initial === undefined ? action : input.value.trim()) : null);
    };
    dialog.append(form);
    document.body.append(dialog);
    dialog.showModal();
    if (initial !== undefined) input.select();
    else cancel.focus();
  });
}
