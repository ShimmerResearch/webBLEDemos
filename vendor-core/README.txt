A build of shimmer-host-core's TypeScript binding (dist/*.js), its shimmer_logandstream.wasm and one
recorded trace. Which host-core commit, how it was built and every file's hash: ../core-source.json.
Refresh with ../sync-core.ps1 (-Build builds first); never hand-copy.

host-core is PRIVATE. This folder is committed on the DEV-1541 branch only as the ticket asks (vendored
like the SDK); pushing or merging that branch, or publishing this repository's main to GitHub Pages,
publishes the library. Decide that before it leaves this machine.
