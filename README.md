# Procedural Gems

Procedural, ray-traced gems and crystals for Three.js scenes and for web pages, the site that presents them, and a small API that tracks releases and usage.

[![procedural-gems: an amethyst crystal rendered next to the landing page headline](https://raw.githubusercontent.com/ZyFou/ProceduralGems/main/docs/images/hero.jpg)](https://gems.zyfod.dev)

| [Playground](https://gems.zyfod.dev/#/playground) | [26 minerals, 10 shapes](https://gems.zyfod.dev) | [Crystal cave](https://gems.zyfod.dev/#/cave) |
| --- | --- | --- |
| [![The playground with a ruby oval brilliant and its controls](https://raw.githubusercontent.com/ZyFou/ProceduralGems/main/docs/images/playground.jpg)](https://gems.zyfod.dev/#/playground) | [![A grid of the 26 minerals grown as crystals](https://raw.githubusercontent.com/ZyFou/ProceduralGems/main/docs/images/library.jpg)](https://gems.zyfod.dev) | [![A quartz cluster in the procedural crystal cave](https://raw.githubusercontent.com/ZyFou/ProceduralGems/main/docs/images/cave.jpg)](https://gems.zyfod.dev/#/cave) |

Live site, docs and playground: **[gems.zyfod.dev](https://gems.zyfod.dev)**

| Folder | What it is |
| --- | --- |
| [`packages/procedural-gems`](packages/procedural-gems) | The npm package. TypeScript, built with esbuild. |
| [`site`](site) | Presentation site: landing page, docs, playground, cave demo, admin dashboard. Vite, React, Tailwind. |
| [`api`](api) | Versions and usage stats. Fastify on Node's built-in SQLite. |
| [`examples`](examples) | Small runnable projects, zipped into the site as downloads. Includes the original cave generator. |
| [`tools`](tools) | Build, size budget, tarball smoke test, example packer. |
| [`.github/workflows`](.github/workflows) | CI, npm publishing, deployment. |

## Develop

Requires Node 22.13 or newer.

```sh
npm install
npm run dev          # site on http://localhost:6071 (builds the library first)
npm run dev:api      # API on http://localhost:6072 (run `npm install` in api/ once)
```

The site imports the library straight from `packages/procedural-gems/src`, so editing a shader updates the page without a build step. The admin dashboard is at `#/admin`; in development the password is `gems-dev`.

```sh
npm test             # library unit tests
npm run test:api     # API tests
npm run typecheck    # library and site
npm run check:lib    # typecheck, test, build, size budget, tarball smoke test
npm run build        # library, example archives, site
```

## The package

Five entry points, all ES modules with type declarations:

| Entry | Contents |
| --- | --- |
| `procedural-gems` | `Gem`, `GemGeometry`, `GemMaterial`, the generator, species and environments |
| `procedural-gems/dom` | `mountGem`, `floatGems` |
| `procedural-gems/element` | `<procedural-gem>` |
| `procedural-gems/export` | GLB, OBJ, STL, PNG, generated code |
| `procedural-gems/cave` | The WebGPU crystal cave |

`tools/size-report.mjs` measures each entry minified and gzipped and fails when one outgrows its budget. `tools/check-package.mjs` packs the tarball, installs it in an empty project and imports every entry from there.

The cave entry is generated: `packages/procedural-gems/src/cave/engine.js` is built from `examples/crystal-cave-generator/src` by `npm run cave:engine`. Edit the original, then regenerate. CI checks that the two agree.

## Release

1. Create a GitHub release with a SemVer tag, for example `v0.2.0`. A prerelease (`v0.3.0-beta.1`, or the pre-release checkbox) goes to the `next` dist-tag; everything else to `latest`.
2. `publish-package.yml` checks out that tag, sets the package version from it, runs `check:lib`, publishes to npm with provenance, attaches the tarball to the release and registers the version with the site API.

No version bump commit is needed: the tag is the version.

One-time setup:

- **npm trusted publishing.** On npmjs.com, add a trusted publisher for the package: this repository, workflow `publish-package.yml`. No `NPM_TOKEN` secret is involved. The very first publish of a new package name has to be done by hand (`npm run pack:lib`, then `npm publish dist/npm/procedural-gems-0.1.0.tgz --access public`), because a trusted publisher can only be attached to a package that exists.
- **Site registration (optional).** Set the repository variable `API_URL` (for example `https://api.example.com/api/v1`) and the secret `RELEASE_TOKEN` to the same value as `RELEASE_TOKEN` in the API's `.env`.

## Deploy

`deploy.yml` runs on every push to `main`: it tests and builds, copies `site/dist` and `api/` to a server with rsync, installs, migrates and restarts both under pm2. Without the deploy secrets it stops after building.

| Kind | Name | Value |
| --- | --- | --- |
| Secret | `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_SSH_KEY` | SSH access to the server |
| Variable | `API_URL` | Public API base, baked into the site build |
| Variable | `SITE_DIR`, `API_DIR` | Default `/home/ProceduralGems`, `/home/ProceduralGemsApi` |
| Variable | `SITE_PORT`, `API_PORT` | Default `6071`, `6072` |

The server needs Node 22.13+, pm2 and an `.env` in the API folder (copy `api/.env.example`; production requires real secrets and refuses to start without them). The SQLite database lives in `api/storage/` on the server and is never touched by a deploy. Serve the site and the API from the same registrable domain (for example `example.com` and `api.example.com`): the admin session cookie is SameSite=Lax and the API refuses cross-site writes.

## The API

See [`api/README.md`](api/README.md). In short: public `GET /api/v1/versions` and `POST /api/v1/events`; password-protected `/api/v1/admin/*` for stats and version management. Usage data holds no cookies, no identifiers and no IP addresses; visitors are counted with a keyed hash that rotates daily, and Do Not Track / Global Privacy Control are honoured.

## License

MIT
