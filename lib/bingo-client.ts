import type { BingoGame } from './bingo-types.ts';

export type BingoState = {
  game: BingoGame;
  pendingIds: number[];
  syncing: boolean;
  syncError: string;
  saveError: string;
  invalidInvite: boolean;
};

function isGame(value: unknown): value is BingoGame {
  if (!value || typeof value !== 'object') return false;
  const game = value as Partial<BingoGame>;
  return typeof game.teamName === 'string' && Array.isArray(game.tasks)
    && game.tasks.every((task) => Number.isInteger(task.id)
      && typeof task.description === 'string' && typeof task.sortOrder === 'number'
      && typeof task.completed === 'boolean');
}

export class BingoClient {
  #state: BingoState;
  #fetch: typeof fetch;
  #url: string;
  #listeners = new Set<() => void>();
  #pending = new Map<number, boolean>();
  #controllers = new Set<AbortController>();
  #readController: AbortController | null = null;
  #reading: Promise<void> | null = null;
  #refreshAgain = false;
  #generation = 0;
  #active = true;
  #disposed = false;

  constructor(initialGame: BingoGame, token: string, fetcher: typeof fetch = fetch) {
    // Browser fetch needs its Window/Worker receiver, not this BingoClient.
    this.#fetch = fetcher.bind(globalThis);
    this.#url = `/api/team/${encodeURIComponent(token)}`;
    this.#state = { game: initialGame, pendingIds: [], syncing: false,
      syncError: '', saveError: '', invalidInvite: false };
  }

  getSnapshot = () => this.#state;

  subscribe = (listener: () => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  #publish(patch: Partial<BingoState>) {
    if (this.#disposed) return;
    this.#state = { ...this.#state, ...patch, pendingIds: [...this.#pending.keys()] };
    this.#listeners.forEach((listener) => listener());
  }

  async #request(path: string, init: RequestInit = {}, controller = new AbortController()) {
    this.#controllers.add(controller);
    const timeout = setTimeout(() => controller.abort(), 15_000);
    try {
      const response = await this.#fetch(path, { ...init, cache: 'no-store', signal: controller.signal });
      // fetch() resolves at headers. Keep cancellation and the timeout active
      // until JSON finishes downloading, especially on mobile connections.
      const data: unknown = response.ok ? await response.json() : null;
      return { response, data };
    } finally {
      clearTimeout(timeout);
      this.#controllers.delete(controller);
    }
  }

  setActive(active: boolean) {
    this.#active = active;
    if (!active) {
      this.#refreshAgain = false;
      this.#readController?.abort();
    }
  }

  refresh = (): Promise<void> => {
    if (this.#disposed || !this.#active || this.#state.invalidInvite) return Promise.resolve();
    this.#refreshAgain = true;
    if (this.#reading) return this.#reading;

    const read = async () => {
      while (this.#refreshAgain && !this.#disposed && this.#active && !this.#state.invalidInvite) {
        this.#refreshAgain = false;
        const generation = this.#generation;
        const controller = new AbortController();
        this.#readController = controller;
        this.#publish({ syncing: true });
        try {
          const { response, data } = await this.#request(this.#url, {}, controller);
          if (this.#disposed || !this.#active || controller.signal.aborted) continue;
          if (response.status === 404) {
            this.#publish({ invalidInvite: true, syncError: 'This invite no longer matches a team. Ask your teammates for their link.' });
            continue;
          }
          if (!response.ok) throw new Error('Refresh failed');
          const game = data;
          if (!isGame(game)) throw new Error('Invalid game response');
          // A GET launched before a write settled cannot replace its result.
          if (generation !== this.#generation || this.#disposed || !this.#active) continue;
          this.#publish({
            game: { ...game, tasks: game.tasks.map((task) => ({ ...task,
              completed: this.#pending.get(task.id) ?? task.completed })) },
            syncError: '',
          });
        } catch {
          if (!this.#disposed && this.#active && generation === this.#generation) {
            this.#publish({ syncError: 'Couldn’t refresh your team’s progress. We’ll try again shortly.' });
          }
        } finally {
          if (this.#readController === controller) this.#readController = null;
        }
      }
    };
    this.#reading = read().finally(() => {
      this.#reading = null;
      this.#publish({ syncing: false });
    });
    return this.#reading;
  };

  retry = () => {
    this.#publish({ saveError: '' });
    return this.refresh();
  };

  setCompleted = async (taskId: number, completed: boolean) => {
    if (this.#disposed || this.#state.invalidInvite || this.#pending.has(taskId)) return;
    const original = this.#state.game.tasks.find((task) => task.id === taskId);
    if (!original || original.completed === completed) return;
    this.#generation++;
    this.#pending.set(taskId, completed);
    this.#publish({ saveError: '', game: { ...this.#state.game,
      tasks: this.#state.game.tasks.map((task) => task.id === taskId ? { ...task, completed } : task) } });

    let saved = false;
    let confirmed = original.completed;
    try {
      const { response, data } = await this.#request(`${this.#url}/progress`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ taskId, completed }),
      });
      if (!response.ok) throw new Error('Save failed');
      const result = data;
      if (!result || typeof result !== 'object' || !('taskId' in result)
          || result.taskId !== taskId || !('completed' in result)
          || typeof result.completed !== 'boolean') throw new Error('Invalid save response');
      saved = true;
      confirmed = result.completed;
    } catch {
      if (!this.#disposed) this.#publish({ saveError: 'Couldn’t save that checkmark. Refresh your progress, then try marking it again.' });
    } finally {
      this.#generation++;
      this.#pending.delete(taskId);
      this.#publish({ game: { ...this.#state.game,
        tasks: this.#state.game.tasks.map((task) => task.id === taskId
          ? { ...task, completed: saved ? confirmed : original.completed } : task) } });
    }
    // Reload authoritative state after success or failure. refresh() coalesces
    // calls, so separate concurrent saves cannot create overlapping GETs.
    await this.refresh();
  };

  dispose() {
    this.#disposed = true;
    this.#refreshAgain = false;
    this.#controllers.forEach((controller) => controller.abort());
    this.#controllers.clear();
    this.#listeners.clear();
  }
}
