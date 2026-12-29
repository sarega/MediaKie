import {ui} from '../i18n';

// Tauri WebViews do not consistently support window.prompt / confirm.
type DialogInput = string | { value: string; label: string; maxLength?: number };
export function workspaceDialog(title: string, message: string, action: string, initial?: DialogInput, dismiss = 'Cancel', choice?:{label:string;items:[string,string][]}) {
  return new Promise<string | null>((resolve) => {
    const dialog = document.createElement('dialog');
    dialog.className = 'm-auto w-[min(92vw,420px)] rounded-2xl border border-neutral-700 bg-neutral-900 p-5 text-neutral-100 shadow-xl backdrop:bg-black/70';
    const form = document.createElement('form');
    form.className = 'space-y-4';
    const heading = document.createElement('h2');
    heading.className = 'break-words text-lg font-semibold';
    heading.textContent = ui(title);
    dialog.setAttribute('aria-label', ui(title));
    const body = document.createElement('p');
    body.className = 'break-words text-sm text-neutral-300';
    body.textContent = ui(message);
    form.append(heading, body);
    const input = document.createElement('input');
    if (initial !== undefined) {
      input.className = 'w-full rounded-lg border border-neutral-600 bg-neutral-950 p-2 text-sm';
      const field = typeof initial === 'string' ? { value: initial, label: 'Session name' } : initial;
      input.setAttribute('aria-label', ui(field.label));
      input.value = field.value;
      input.maxLength = field.maxLength ?? 200;
      input.required = true;
      form.append(input);
    }
    const select = document.createElement('select');
    if (choice) {
      const label=document.createElement('label');
      label.className='block text-sm text-neutral-300';
      label.textContent=ui(choice.label);
      select.className='mt-1 block w-full rounded-lg border border-neutral-600 bg-neutral-950 p-2 text-neutral-100';
      for(const [value,text] of choice.items)select.add(new Option(ui(text),value));
      label.append(select);
      form.append(label);
    }
    const buttons = document.createElement('div');
    buttons.className = 'flex justify-end gap-2 text-sm';
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'rounded-lg border border-neutral-600 px-3 py-2';
    cancel.textContent = ui(dismiss);
    cancel.onclick = () => dialog.close();
    const ok = document.createElement('button');
    ok.className = 'rounded-lg bg-violet-600 px-3 py-2 text-white hover:bg-violet-500';
    ok.textContent = ui(action);
    buttons.append(cancel, ok);
    form.append(buttons);
    form.onsubmit = (e) => {
      e.preventDefault();
      if (initial === undefined || input.value.trim()) dialog.close('ok');
    };
    dialog.onclose = () => {
      dialog.remove();
      resolve(dialog.returnValue === 'ok' ? (choice ? select.value : initial === undefined ? action : input.value.trim()) : null);
    };
    dialog.append(form);
    document.body.append(dialog);
    dialog.showModal();
    if (initial !== undefined) input.select();
    else cancel.focus();
  });
}
