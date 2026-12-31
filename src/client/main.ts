import { App } from './app.ts';
import { Refresher } from './data/refresh.ts';
import { serverSource } from './data/source.ts';
import { WorkspaceStore } from './data/store.ts';
import { element } from './element.ts';
import { connectKeyboard } from './keyboard.ts';
import { serverCalls } from './terminals/calls.ts';
import { connectTerminalControls } from './terminals/controls.ts';
import { TerminalStore } from './terminals/store.ts';
import { connectHands } from './space/hands.ts';
import { connectMouse } from './space/mouse.ts';
import { Stage } from './space/stage.ts';
import '@fontsource/vt323/latin.css';
import './style.css';

const canvas = element('space', HTMLCanvasElement);
const enter = element('enter', HTMLButtonElement);
const note = element('note', HTMLParagraphElement);
const live = element('live', HTMLDivElement);
const announce = (text: string) => (live.textContent = text);

let updateHands = () => {};
let animate: (seconds: number) => void = () => {};
const stage = new Stage(canvas, (seconds) => {
  updateHands();
  animate(seconds);
});
updateHands = connectHands(stage);
const store = new WorkspaceStore(serverSource);
const terminals = new TerminalStore(serverCalls);
const controls = connectTerminalControls(terminals, announce);
const app = new App({ store, terminals, controls }, stage.space, announce);
const stillness = matchMedia('(prefers-reduced-motion: reduce)');
animate = (seconds) => {
  if (stillness.matches) return;
  app.animate(seconds);
  stage.animate(seconds);
};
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
stage.renderer.xr.addEventListener('sessionstart', () => {
  presenting(true);
  terminals.live.stop();
  const session = stage.renderer.xr.getSession();
  // Taking the headset off hides it. Keys must not keep going to a screen nobody sees.
  session?.addEventListener('visibilitychange', () => {
    if (session.visibilityState === 'hidden') terminals.live.stop();
  });
});
stage.renderer.xr.addEventListener('sessionend', () => {
  presenting(false);
  terminals.live.stop();
});

/** Panels are drawn once, so the font must be there first. A missing font must not stop the app. */
async function loadFont(): Promise<void> {
  const tooLong = new Promise((resolve) => setTimeout(resolve, 3000));
  await Promise.race([document.fonts.load('32px VT323').catch(() => {}), tooLong]);
}

const refreshCheckMs = 10_000;

void loadFont().then(() => {
  app.start();
  const refresher = new Refresher(store, Date.now());
  setInterval(() => {
    // Some browsers call the page hidden while it is being used in VR.
    const watched = !document.hidden || stage.renderer.xr.isPresenting;
    if (watched) void refresher.tick(Date.now());
  }, refreshCheckMs);
});
void offerVr();
