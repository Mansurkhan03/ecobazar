# Ecobazar

The workspace links three independently versioned applications.

- `api/` contains the Symfony and API Platform backend, Docker runtime, domain documentation and implementation plans. It retains the starter kit's GPL-3.0-or-later licensing.
- `app/` contains the Vue and Vite customer storefront.
- `admin/` contains the Vue and Vite store management panel.

Clone the workspace and its submodules together.

```sh
git clone --recurse-submodules https://github.com/mansurkhan03/ecobazar.git
cd ecobazar
```

For an existing clone, initialize the pinned submodule revisions.

```sh
git submodule update --init --recursive
```

Follow each submodule's README for environment configuration and startup. Start with `api/bin/bootstrap`, then configure both frontend API URLs using their `.env.example` templates. Private environment files, dependencies and generated data remain local.

The parent records a specific commit for each submodule. To develop in a submodule, switch it to `main`. Publish its changes first, then commit the updated submodule reference in the parent.

Shared project requirements and plans are tracked under `api/docs/project/` and `api/plans/`. The original workspace's root `docs/` and `plans/` are local copies excluded from this repository. The large local Figma design's location and checksum are documented in `api/docs/project/README.md`.
