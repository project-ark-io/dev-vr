import { Group } from 'three';
import { readAddress, writeAddress } from './address.ts';
import type { Change, WorkspaceStore } from './data/store.ts';
import { DetailPanel } from './panels/detail.ts';
import type { Panel } from './panels/panel.ts';
import { createMessage, createToolbar } from './panels/toolbar.ts';
import { Columns } from './space/columns.ts';
import { eyeHeight } from './space/layout.ts';

const textScales = [0.85, 1, 1.2, 1.4];

/** Connects the data to the panels. Mouse, hands and keyboard all end up here. */
export class App {
  readonly columns: Columns;
  readonly detail: DetailPanel;
  readonly #store: WorkspaceStore;
  readonly #space: Group;
  readonly #browse = new Group();
  readonly #announce: (text: string) => void;
  #message: Panel | null = null;
  #textSize = 1;

  constructor(store: WorkspaceStore, space: Group, announce: (text: string) => void) {
    this.#store = store;
    this.#space = space;
    this.#announce = announce;
    this.columns = new Columns(this.#browse, store);
    this.detail = new DetailPanel({
      close: () => this.close(),
      retry: () => void store.retryDetail(),
      changed: () => this.#announceTab(),
      moved: () => this.#announce(this.detail.reader.position),
    });
    this.detail.panel.moveTo({ x: 0, y: eyeHeight, z: -1.25, yaw: 0, pitch: 0 });
    const toolbar = createToolbar({
      smaller: () => this.changeText(-1),
      larger: () => this.changeText(1),
      reload: () => void this.#load(),
    });
    toolbar.moveTo({ x: 0, y: eyeHeight - 0.72, z: -1.05, yaw: 0, pitch: -0.6 });
    space.add(this.#browse, toolbar.mesh);
    store.subscribe((change) => this.#update(change));
    addEventListener('popstate', () => void store.show(readAddress(location.hash)));
  }

  start(): void {
    this.#store.open = readAddress(location.hash);
    this.#showOpen();
    void this.#load();
  }

  async #load(): Promise<void> {
    await this.#store.load();
    const { workspace, open } = this.#store;
    if (workspace.status !== 'ready' || open) return;
    this.#announce(`Loaded ${workspace.value.repos.length} repos`);
  }

  close(): void {
    void this.#store.show(null);
  }

  changeText(step: 1 | -1): void {
    this.#textSize = Math.max(0, Math.min(textScales.length - 1, this.#textSize + step));
    const scale = textScales[this.#textSize] ?? 1;
    this.columns.textScale = scale;
    this.columns.redraw();
    this.detail.setTextScale(scale);
    this.#announce(`Text size ${this.#textSize + 1} of ${textScales.length}`);
  }

  #update(change: Change): void {
    if (change.kind === 'workspace') {
      this.columns.rebuild();
      this.#showMessage();
      this.#showOpen();
    }
    if (change.kind === 'repo') this.columns.rebuildRepo(change.repoId);
    if (change.kind === 'open') this.#showOpen();
    if (change.kind === 'detail') {
      this.detail.show(this.#store.detail);
      const { detail } = this.#store;
      if (detail.status === 'failed') this.#announce("Couldn't load this pull request");
      if (detail.status === 'ready') this.#announce(`Opened ${detail.value.pullRequest.title}`);
    }
  }

  /** The list stays where it was behind the open pull request, so closing returns to the same place. */
  #showOpen(): void {
    const { open } = this.#store;
    this.#browse.visible = open === null;
    this.detail.show(this.#store.detail);
    if (open) this.#space.add(this.detail.panel.mesh);
    else this.detail.panel.mesh.removeFromParent();
    const address = writeAddress(open);
    if (address !== (location.hash || '#/')) history.pushState(null, '', address);
  }

  #showMessage(): void {
    this.#message?.dispose();
    this.#message = null;
    const { workspace } = this.#store;
    if (workspace.status === 'ready' && workspace.value.repos.length > 0) return;
    const text = {
      loading: 'Loading workspace…',
      failed: "Couldn't reach the local server",
      ready: 'This workspace has no repos yet',
    }[workspace.status];
    const retry = workspace.status === 'loading' ? null : () => void this.#load();
    this.#message = createMessage(text, retry);
    this.#message.moveTo({ x: 0, y: eyeHeight, z: -1.6, yaw: 0, pitch: 0 });
    this.#browse.add(this.#message.mesh);
    this.#announce(text);
  }

  #announceTab(): void {
    const { tab } = this.detail.reader;
    this.#announce(tab === 0 ? 'Overview' : (this.detail.detail?.files[tab - 1]?.path ?? ''));
  }
}
