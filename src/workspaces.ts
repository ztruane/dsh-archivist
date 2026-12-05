/**
 * One MemoryStore per workspace. The plugin host may serve several cwds in one
 * process, and each workspace now has its own memory directory (default
 * `<cwd>/.memory`). A store is never repointed while an ingest job is using it:
 * changing the storage setting drops the cache, while an in-flight compile
 * keeps writing to the root it started with.
 * @module ./workspaces.ts
 */
import { resolve } from 'node:path'
import { MemoryStore } from './store.ts'
import { normalizePath } from './util.ts'

interface Entry {
  root: string
  store: MemoryStore
}

export class WorkspaceStores {
  private entries = new Map<string, Entry>()
  /** Workspaces whose directory is currently being deleted. */
  private purging = new Set<string>()
  private readonly rootFor: (cwd: string) => string

  constructor(rootFor: (cwd: string) => string) {
    this.rootFor = rootFor
  }

  private key(cwd: string): string {
    return normalizePath(resolve(cwd))
  }

  /** Resolve the store for `cwd`, creating it (and its index) lazily. */
  get(cwd: string): MemoryStore {
    const key = this.key(cwd)
    const root = resolve(this.rootFor(cwd))
    const existing = this.entries.get(key)
    // During a purge the cached store is already closed. Return it instead of
    // creating a fresh store that could recreate files while deletion runs;
    // its writes throw until the purge finishes and the entry is dropped.
    if (this.purging.has(key) && existing) return existing.store
    if (existing && existing.root === root && !existing.store.isClosed) return existing.store
    const store = new MemoryStore(root, cwd)
    this.entries.set(key, { root, store })
    return store
  }

  /** Absolute memory directory for `cwd`. */
  rootOf(cwd: string): string {
    return resolve(this.rootFor(cwd))
  }

  /**
   * Purge one workspace under a hub-level barrier. In-flight jobs that already
   * hold the store see it close; new lookups get the closed store until the
   * deletion completes, so nothing recreates a page mid-purge.
   */
  async purge(cwd: string): Promise<string> {
    const key = this.key(cwd)
    if (this.purging.has(key)) throw new Error('memory purge is already running for this workspace')
    const store = this.get(cwd)
    this.purging.add(key)
    try {
      return await store.purge()
    } finally {
      this.entries.delete(key)
      this.purging.delete(key)
    }
  }

  /** Forget a workspace store, e.g. after its directory was purged. */
  drop(cwd: string): void {
    this.entries.delete(this.key(cwd))
  }

  /**
   * Drop every cached store after a storage-setting change. In-flight jobs keep
   * their old store object and finish in the old root; new work resolves the new
   * setting on its next `get`.
   */
  dropAll(): void {
    this.entries.clear()
  }

  /** Stores currently cached; used only for diagnostics and tests. */
  cached(): MemoryStore[] {
    return [...this.entries.values()].map((entry) => entry.store)
  }
}
