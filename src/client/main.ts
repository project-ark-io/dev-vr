import { App } from './app.ts';
import { serverSource } from './data/source.ts';
import { WorkspaceStore } from './data/store.ts';
import { connectKeyboard } from './keyboard.ts';
import { connectHands } from './space/hands.ts';
import { connectMouse } from './space/mouse.ts';
import { Stage } from './space/stage.ts';
import './style.css';

function element<T extends HTMLElement>(id: string, type: new () => T): T {
  const found = document.getElementById(id);
  if (!(found instanceof type)) throw new Error(`Missing element: ${id}`);
  return found;
}

const canvas = element('space', HTMLCanvasElement);
const enter = element('enter', HTMLButtonElement);
const note = element('note', HTMLParagraphElement);
const live = element('live', HTMLDivElement);
const announce = (text: string) => (live.textContent = text);

let updateHands = () => {};
const stage = new Stage(canvas, () => updateHands());
updateHands = connectHands(stage);
const store = new WorkspaceStore(serverSource);
const app = new App(store, stage.space, announce);
connectMouse(canvas, stage);
connectKeyboard(canvas, { app, store, stage }, announce);

async function supportsVr(): Promise<boolean> {
  return (await navigator.xr?.isSessionSupported('immersive-vr').catch(() => false)) ?? false;
}

async function offerVr(): Promise<void> {
  if (await supportsVr()) {
    enter.textContent = 'Enter VR';
  } else if (import.meta.env.DEV) {
    enter.textContent = 'Enter VR with a pretend headset';
    note.textContent = 'No headset found.';
  } else {
    note.textContent = 'No headset found. This is the desktop preview.';
    return;
  }
  enter.hidden = false;
}

async function enterVr(): Promise<void> {
  if (import.meta.env.DEV && !(await supportsVr())) {
    const { startEmulator } = await import('./emulator.ts');
    Object.assign(window, { emulatedHeadset: startEmulator() });
  }
  await stage.enterVr();
}

enter.addEventListener('click', () => {
  note.textContent = '';
  enterVr().catch(() => (note.textContent = "Couldn't start VR. Check the headset and try again."));
});
const presenting = (active: boolean) => document.body.classList.toggle('presenting', active);
stage.renderer.xr.addEventListener('sessionstart', () => presenting(true));
stage.renderer.xr.addEventListener('sessionend', () => presenting(false));

app.start();
void offerVr();
