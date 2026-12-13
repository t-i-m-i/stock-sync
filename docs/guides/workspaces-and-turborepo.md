# Workspaces and Turborepo

## The words you need

- **Workspace:** a folder with its own `package.json` that belongs to a bigger repository. Here: every folder under `apps/` and `packages/`.
- **Monorepo:** one git repository holding several workspaces.
- **Workspace dependency:** `"@stock-sync/contracts": "workspace:*"` means "use the folder in this repo, not a registry package".
- **Internal ("just-in-time") package:** a workspace whose `exports` point at TypeScript source (`./src/index.ts`). There is no build step; Bun and Vite compile it when an app imports it.
- **Turborepo:** a task runner that knows the workspace graph. It runs one script name across all workspaces, in dependency order, in parallel where it can, and caches results.

## Bun workspaces

Bun supports workspaces natively. The root `package.json` says where they are:

```json
{ "workspaces": ["apps/*", "packages/*"] }
```

`bun install` at the root installs everything once into one `node_modules` and links the workspaces to each other.
pnpm works the same way: the list moves to `pnpm-workspace.yaml`, and `workspace:*` stays. Moving between the two is a small change.

Add a dependency to one workspace: `bun add --cwd apps/shop-api express`.

## Turborepo

`turbo.json` declares the tasks:

```json
"typecheck": { "dependsOn": ["^typecheck"] }   // ^ = first run it in the packages I depend on
"build":     { "dependsOn": ["^build"], "outputs": ["dist/**"] }
"dev":       { "cache": false, "persistent": true }   // never finishes, never cached
```

Root scripts such as `"test": "turbo run test"` run the `test` script in every workspace that has one.
Run it twice without changing anything and the second run says `FULL TURBO`: nothing re-ran, results come from the cache.
`bun run lint` / `typecheck` / `test` are the commands worth showing in CI.

You can also target one workspace: `bunx turbo run test --filter=@stock-sync/shop-api`.

## Why the packages are split this way

| package                 | why it is separate                                                                                 |
| ----------------------- | -------------------------------------------------------------------------------------------------- |
| `@stock-sync/contracts` | Both apps and both UIs depend on the same types. One edit changes all of them.                     |
| `@stock-sync/bus`       | The only place that imports `kafkajs`. Apps depend on an interface and tests use a memory version. |
| `@stock-sync/ui`        | Avoids copying the polling hook and styles into both frontends.                                    |

## Tests under Bun

The code uses `bun:sqlite`, so tests have to run on the Bun runtime. The `test` scripts are `bun --bun vitest run`: the `--bun` makes Vitest itself run on Bun instead of Node.
