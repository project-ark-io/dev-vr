import { element } from './element.ts';
import { Refused, serverCalls } from './terminals/calls.ts';
import '@fontsource/vt323/latin.css';
import './approve.css';

/** The page for a phone: add its passkey once, then unlock a headset with it. */
const approve = element('approve', HTMLFormElement);
const number = element('number', HTMLInputElement);
const setup = element('setup', HTMLFormElement);
const code = element('code', HTMLInputElement);
const note = element('note', HTMLParagraphElement);

async function show(): Promise<void> {
  const { offered, ready } = await serverCalls.lock();
  approve.hidden = !offered || !ready;
  setup.hidden = !offered || ready;
  if (!offered) note.textContent = 'This workspace has no terminals.';
}

async function attempt(form: HTMLFormElement, work: () => Promise<string>): Promise<void> {
  const button = form.querySelector('button');
  note.textContent = '';
  if (button) button.disabled = true;
  note.textContent = await work();
  if (button) button.disabled = false;
}

approve.addEventListener('submit', (event) => {
  event.preventDefault();
  void attempt(approve, async () => {
    try {
      await serverCalls.approve(number.value);
      number.value = '';
      return 'Done. Your terminals are opening in the headset.';
    } catch (error) {
      if (error instanceof Refused && error.status === 404) {
        return 'No headset is showing that number. Check it, or ask again in the headset.';
      }
      return "Couldn't unlock the headset. Try again.";
    }
  });
});

setup.addEventListener('submit', (event) => {
  event.preventDefault();
  void attempt(setup, async () => {
    try {
      await serverCalls.addPasskey(code.value);
    } catch {
      return "Couldn't add this phone. Check the code, or make a new one.";
    }
    code.value = '';
    // Adding a passkey also unlocks the device it is on, which this page has no use for.
    await serverCalls.close().catch(() => {});
    await show();
    return 'This phone is added.';
  });
});

show().catch(() => (note.textContent = "Couldn't reach your computer. Reload to try again."));
