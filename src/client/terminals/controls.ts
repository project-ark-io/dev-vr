import type { TerminalStore } from './store.ts';

function element<T extends HTMLElement>(id: string, type: new () => T): T {
  const found = document.getElementById(id);
  if (!(found instanceof type)) throw new Error(`Missing element: ${id}`);
  return found;
}

/**
 * The parts of terminals that are ordinary page controls: the passkey prompt belongs to the
 * browser, and a real text field is what brings up the headset's own keyboard and dictation.
 */
export function connectTerminalControls(
  store: TerminalStore,
  announce: (text: string) => void,
): { unlock: () => void; type: () => void } {
  const lock = element('lock', HTMLButtonElement);
  const setup = element('setup', HTMLFormElement);
  const code = element('code', HTMLInputElement);
  const typing = element('typing', HTMLFormElement);
  const line = element('line', HTMLInputElement);
  const note = element('note', HTMLParagraphElement);
  const presenting = () => document.body.classList.contains('presenting');

  const say = (text: string) => {
    note.textContent = text;
    announce(text);
  };
  const attempt = async (work: () => Promise<void>, failed: string) => {
    note.textContent = '';
    lock.disabled = true;
    try {
      await work();
      say('Terminals are unlocked');
    } catch {
      say(failed);
    } finally {
      lock.disabled = false;
    }
  };
  const unlock = () => {
    // The browser's passkey prompt can't be shown inside VR.
    if (presenting()) return say('Leave VR, unlock terminals on the page, then come back');
    void attempt(() => store.unlock(), "Couldn't unlock. Try again with your passkey.");
  };
  lock.addEventListener('click', () => {
    if (store.lock.open) void store.close().then(() => say('Terminals are locked'));
    else unlock();
  });
  setup.addEventListener('submit', (event) => {
    event.preventDefault();
    const typed = code.value;
    code.value = '';
    const failed = "Couldn't add a passkey. Check the code, or make a new one.";
    void attempt(() => store.addPasskey(typed), failed);
  });
  line.addEventListener('input', () => store.prepare({ text: line.value }));
  typing.addEventListener('submit', (event) => {
    event.preventDefault();
    // In VR, Done only closes the keyboard. Sending is its own press on the panel.
    if (presenting()) return line.blur();
    if (line.value) void store.send(true);
    else store.prepare({ key: 'enter' });
  });
  store.subscribe(() => {
    const { offered, ready, open } = store.lock;
    lock.hidden = !offered || !ready;
    lock.textContent = open ? 'Lock terminals' : 'Unlock terminals';
    setup.hidden = !offered || ready;
    typing.hidden = !open || store.watched === null;
    const text = store.draft && 'text' in store.draft ? store.draft.text : '';
    if (line.value !== text) line.value = text;
  });
  return { unlock, type: () => line.focus() };
}
