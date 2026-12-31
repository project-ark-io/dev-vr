import { element } from '../element.ts';
import { askText } from './number.ts';
import type { TerminalStore } from './store.ts';
import { connectLiveKeys } from './strokes.ts';

/**
 * The parts of terminals that are ordinary page controls: the passkey prompt belongs to the
 * browser, and a real text field is what brings up the headset's own keyboard and dictation.
 */
export function connectTerminalControls(
  store: TerminalStore,
  announce: (text: string) => void,
): { unlock: () => void; stopAsking: () => void; type: () => void } {
  const lock = element('lock', HTMLButtonElement);
  const ask = element('ask', HTMLButtonElement);
  const setup = element('setup', HTMLFormElement);
  const code = element('code', HTMLInputElement);
  const typing = element('typing', HTMLFormElement);
  const line = element('line', HTMLInputElement);
  const note = element('note', HTMLParagraphElement);
  let said: string | null = null;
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
  const askPhone = async () => {
    try {
      if (await store.ask()) say('Terminals are unlocked');
      else if (!store.asking) say('Not unlocked. Ask again when your phone is ready.');
    } catch {
      say("Couldn't ask your phone. Try again.");
    }
  };
  const unlock = () => {
    // The browser's passkey prompt can't be shown inside VR, but a phone can answer instead.
    if (presenting()) return void askPhone();
    void attempt(() => store.unlock(), "Couldn't unlock. Try again with your passkey.");
  };
  lock.addEventListener('click', () => {
    if (store.lock.open) void store.close().then(() => say('Terminals are locked'));
    else unlock();
  });
  ask.addEventListener('click', () => (store.asking ? store.stopAsking() : void askPhone()));
  setup.addEventListener('submit', (event) => {
    event.preventDefault();
    const typed = code.value;
    code.value = '';
    const failed = "Couldn't add a passkey. Check the code, or make a new one.";
    void attempt(() => store.addPasskey(typed), failed);
  });
  connectLiveTyping(store, say);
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
    ask.hidden = lock.hidden || open;
    ask.textContent = store.asking ? 'Stop waiting' : 'Unlock with my phone';
    if (store.asking && store.asking !== said) say(askText(store.asking));
    said = store.asking;
    setup.hidden = !offered || ready;
    typing.hidden = !open || store.watched === null || store.live.id !== null;
    const text = store.draft && 'text' in store.draft ? store.draft.text : '';
    if (line.value !== text) line.value = text;
  });
  return { unlock, stopAsking: () => store.stopAsking(), type: () => line.focus() };
}

/** The button for live typing, and the keys themselves while it is on. */
function connectLiveTyping(store: TerminalStore, say: (text: string) => void): void {
  const button = element('keys', HTMLButtonElement);
  button.addEventListener('click', () => {
    if (store.live.id) return store.live.stop();
    store.startLive();
    // So that no button or text field is left with the focus.
    if (store.live.id) element('space', HTMLCanvasElement).focus();
  });
  connectLiveKeys({
    active: () => store.live.id !== null,
    press: (stroke) => store.live.press(stroke),
    stop: () => store.live.stop(),
    refusePaste: () => say('Only one line can be pasted at a time'),
  });
  store.subscribe(() => {
    button.hidden = !store.lock.open || store.watched === null;
    button.textContent = store.live.id ? 'Stop typing' : 'Live keyboard';
  });
}
