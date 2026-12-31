import type { Group } from 'three';
import type { Repo } from '../model/schema.ts';
import { readAddress, writeAddress } from './address.ts';
import { home, type Change, type Spot, type WorkspaceStore } from './data/store.ts';
import { tendList } from './data/tend.ts';
import { systemsOf, type SystemParts } from './data/systems.ts';
import { DetailPanel } from './panels/detail.ts';
import type { Panel } from './panels/panel.ts';
import { createServicePanel, describeService, type ServiceDetail } from './panels/service.ts';
import { createMessage, createToolbar } from './panels/toolbar.ts';
import { RepoView } from './space/repo-view.ts';
import { eyeHeight } from './space/layout.ts';
import { SystemMap } from './space/system-map.ts';
import { SystemView } from './space/system-view.ts';
import { TendView } from './space/tend-view.ts';
import type { View } from './space/view.ts';
import { TerminalScreens, type TerminalControls } from './terminals/screens.ts';
import type { TerminalStore } from './terminals/store.ts';

const textScales = [0.85, 1, 1.2, 1.4];
/** Taller than the others, so it sits a little lower to stay clear of the title. */
const servicePlace = { x: 0, y: eyeHeight - 0.06, z: -1.25, yaw: 0, pitch: 0 };
const inFront = { x: 0, y: eyeHeight, z: -1.25, yaw: 0, pitch: 0 };

export interface AppParts {
  store: WorkspaceStore;
  terminals: TerminalStore;
  controls: TerminalControls;
}

/** Connects the data to what is on screen. Mouse, hands and keyboard all end up here. */
export class App {
  readonly detail: DetailPanel;
  readonly #terminals: TerminalScreens;
  readonly #toolbar: Panel;
  readonly #map: SystemMap;
  readonly #system: SystemView;
  readonly #repo: RepoView;
  readonly #tend: TendView;
  readonly #store: WorkspaceStore;
  readonly #space: Group;
  readonly #announce: (text: string) => void;
  #systems: SystemParts[] = [];
  #message: Panel | null = null;
  #service: Panel | null = null;
  #textSize = 1;

  constructor(
    { store, terminals, controls }: AppParts,
    space: Group,
    announce: (text: string) => void,
  ) {
    this.#store = store;
    this.#space = space;
    this.#announce = announce;
    const textScale = () => this.#scale;
    const go = (spot: Partial<Spot>) => void store.go({ ...home, ...spot });
    this.#map = new SystemMap({ store, terminals }, textScale, go);
    this.#system = new SystemView(store, textScale, go);
    this.#repo = new RepoView(store, textScale);
    const list = () => tendList(this.#systems, store);
    const openTask = (spot: Partial<Spot>) => go({ ...spot, tending: true });
    this.#tend = new TendView({ list, go: openTask, close: () => this.close(), textScale });
    this.#terminals = new TerminalScreens(
      { store, terminals, controls, space, textScale },
      announce,
    );
    terminals.subscribe((change) => {
      if (change === 'lock' || change === 'list') this.#map.rebuild(this.#systems);
    });
    this.detail = new DetailPanel({
      close: () => this.close(),
      retry: () => void store.retryDetail(),
      changed: () => this.#announceTab(),
      moved: () => this.#announce(this.detail.reader.position),
    });
    this.detail.panel.moveTo(inFront);
    this.#toolbar = createToolbar({
      map: () => void store.go(home),
      terminals: () => go({ terminals: { id: null } }),
      tend: () => this.tend(),
      tasks: () => list().tasks.length,
      smaller: () => this.changeText(-1),
      larger: () => this.changeText(1),
      reload: () => void this.#load(),
    });
    this.#toolbar.moveTo({ x: 0, y: eyeHeight - 0.72, z: -1.05, yaw: 0, pitch: -0.6 });
    space.add(this.#toolbar.mesh);
    store.subscribe((change) => this.#update(change));
    addEventListener('popstate', () => void store.go(readAddress(location.hash)));
  }

  /** What the arrow keys move around, or null while something is open in front of it. */
  get view(): View | null {
    const { systemId, repoId, serviceId, pullRequest, terminals, tending } = this.#store.spot;
    if (serviceId || pullRequest || terminals?.id) return null;
    if (terminals) return this.#terminals.view;
    if (repoId) return this.#repo;
    if (tending) return this.#tend;
    return systemId ? this.#system : this.#map;
  }

  get #repos(): Repo[] {
    const { workspace } = this.#store;
    return workspace.status === 'ready' ? workspace.value.repos : [];
  }

  get #scale(): number {
    return textScales[this.#textSize] ?? 1;
  }

  /** Opens the keyboard for the terminal on screen. */
  type(): void {
    this.#terminals.type();
  }

  tend(): void {
    this.#tend.leave();
    void this.#store.go({ ...home, tending: true });
  }

  start(): void {
    // Drawn before its font had loaded.
    this.#toolbar.redraw();
    this.#store.spot = readAddress(location.hash);
    this.#showSpot();
    void this.#load();
  }

  animate(seconds: number): void {
    this.view?.animate(seconds);
  }

  async #load(): Promise<void> {
    await Promise.all([this.#store.load(), this.#terminals.load()]);
    const { workspace, open } = this.#store;
    if (workspace.status === 'ready' && !open) {
      this.#announce(`Loaded ${this.#systems.length} systems`);
    }
  }

  /** Goes back one step: to the tend list if it was opened from there. Otherwise from a pull request to its repo, then its system, then the map. */
  close(): void {
    const { systemId, repoId, serviceId, pullRequest, terminals, tending } = this.#store.spot;
    const below = tending && (pullRequest || serviceId || repoId);
    if (below && pullRequest && repoId) void this.#store.show(null);
    else if (below) void this.#store.go({ ...home, tending });
    else if (terminals?.id) void this.#store.go({ ...home, terminals: { id: null } });
    else if (pullRequest) {
      const holds = ({ repos }: SystemParts) => repos.some(({ id }) => id === pullRequest.repoId);
      const owner = systemId ?? this.#systems.find(holds)?.id ?? null;
      void this.#store.go({ ...home, systemId: owner, repoId: pullRequest.repoId });
    } else if (serviceId || repoId) void this.#store.go({ ...home, systemId });
    else void this.#store.go(home);
  }

  changeText(step: 1 | -1): void {
    this.#textSize = Math.max(0, Math.min(textScales.length - 1, this.#textSize + step));
    this.#map.redraw();
    this.#system.redraw();
    this.#repo.redraw();
    this.#tend.redraw();
    this.#terminals.view.redraw();
    this.detail.setTextScale(this.#scale);
    this.#showService();
    this.#announce(`Text size ${this.#textSize + 1} of ${textScales.length}`);
  }

  #update(change: Change): void {
    if (change.kind !== 'repo' && change.kind !== 'open' && change.kind !== 'detail') {
      const { workspace, services } = this.#store;
      this.#systems = workspace.status === 'ready' ? systemsOf(workspace.value, services) : [];
      this.#map.rebuild(this.#systems);
      if (change.kind === 'workspace') this.#showMessage();
      this.#showSpot();
    }
    if (change.kind === 'repo') {
      this.#repo.updateRepo(change.repoId);
      this.#system.redraw();
      this.#map.redraw();
    }
    // Counts what needs tending, so it follows every new fact.
    this.#toolbar.redraw();
    this.#tend.redraw();
    if (change.kind === 'open') {
      this.#showSpot();
      this.#announceSpot();
    }
    if (change.kind === 'detail') {
      this.detail.show(this.#store.detail);
      const { detail } = this.#store;
      if (detail.status === 'failed') this.#announce("Couldn't load this pull request");
      if (detail.status === 'ready') this.#announce(`Opened ${detail.value.pullRequest.title}`);
    }
  }

  /** Only what is showing stays in the space, because pointing also finds hidden things. */
  #showSpot(): void {
    const { workspace, services, spot, open } = this.#store;
    if (!this.#terminals.show(spot)) return;
    const system = this.#systems.find(({ id }) => id === spot.systemId);
    const loaded = workspace.status === 'ready' && services.status !== 'loading';
    if (spot.systemId && !system && loaded) return void this.#store.go({ ...spot, systemId: null });
    if (system) this.#system.show(system);
    const repo = this.#repos.find(({ id }) => id === spot.repoId);
    if (spot.repoId && !repo && workspace.status === 'ready') {
      return void this.#store.go({ ...spot, repoId: null });
    }
    if (repo) this.#repo.show(repo);
    const { view } = this;
    for (const item of [this.#map, this.#system, this.#repo, this.#tend, this.#terminals.view]) {
      if (item === view) this.#space.add(item.group);
      else item.group.removeFromParent();
    }
    this.#showService();
    this.detail.show(this.#store.detail);
    if (open) this.#space.add(this.detail.panel.mesh);
    else this.detail.panel.mesh.removeFromParent();
    const address = writeAddress(spot);
    if (address !== (location.hash || '#/')) history.pushState(null, '', address);
  }

  #serviceDetail(): ServiceDetail | null {
    const { services, spot, open } = this.#store;
    if (services.status !== 'ready' || open) return null;
    const service = services.value.services.find(({ id }) => id === spot.serviceId);
    if (!service) return null;
    const links = this.#store.deploys.status === 'ready' ? this.#store.deploys.value.deploys : [];
    const shipped = links.flatMap((deploy) => {
      const repo = this.#repos.find(({ id }) => id === deploy.repoId);
      return repo && deploy.serviceId === service.id ? [{ repo, deploy }] : [];
    });
    return { ...services.value, service, shipped };
  }

  #showService(): void {
    this.#service?.dispose();
    this.#service = null;
    const { services, spot, open } = this.#store;
    const detail = this.#serviceDetail();
    if (detail) {
      const actions = {
        close: () => this.close(),
        openRepo: (repoId: string) => void this.#store.go({ ...spot, serviceId: null, repoId }),
        open: (serviceId: string) => {
          const owner = this.#systems.find((system) =>
            system.services.some(({ id }) => id === serviceId),
          );
          void this.#store.go({ ...home, serviceId, systemId: owner?.id ?? spot.systemId });
        },
      };
      this.#service = createServicePanel(detail, actions, this.#scale);
    } else if (spot.serviceId && !open) {
      const waiting = services.status === 'loading';
      const text = waiting ? 'Loading service…' : "Couldn't find this service";
      this.#service = createMessage(text, waiting ? null : () => this.close(), 'Go back');
    }
    if (this.#service) this.#space.add(this.#service.moveTo(servicePlace).mesh);
  }

  #showMessage(): void {
    this.#message?.dispose();
    this.#message = null;
    const { workspace } = this.#store;
    if (workspace.status === 'ready' && this.#systems.length > 0) return;
    const text = {
      loading: 'Loading workspace…',
      failed: "Couldn't reach the local server",
      ready: 'This workspace has nothing in it yet',
    }[workspace.status];
    const retry = workspace.status === 'loading' ? null : () => void this.#load();
    this.#message = createMessage(text, retry);
    this.#message.moveTo({ ...inFront, z: -1.6 });
    this.#map.group.add(this.#message.mesh);
    this.#announce(text);
  }

  #announceSpot(): void {
    const { spot, open } = this.#store;
    if (open) return;
    if (spot.terminals) return this.#announce(this.#terminals.describe());
    const service = this.#serviceDetail();
    if (service) return this.#announce(describeService(service));
    if (spot.repoId) return this.#announce(this.#repo.describe());
    if (spot.tending) return this.#announce(this.#tend.describe());
    const system = this.#systems.find(({ id }) => id === spot.systemId);
    this.#announce(system ? `Inside ${system.name}` : 'Map of systems');
  }

  #announceTab(): void {
    const { tab } = this.detail.reader;
    this.#announce(tab === 0 ? 'Overview' : (this.detail.detail?.files[tab - 1]?.path ?? ''));
  }
}
