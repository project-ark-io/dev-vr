# Working on Dev VR

This repo is public. Read this before changing anything.

- Never add a real private repo name, cloud project or account ID, credential, or screenshot of real work. Use `samples/workspace`. The pre-push check is a backstop, not a guarantee.
- The model in `src/model` names no product, cloud, code host or agent tool. Put those in `src/adapters`.
- Every adapter passes the shared tests in `test/contract`.
- Adapters only read, except terminals, which sit behind the lock in `src/server/terminals`. Never reach a terminal another way. Anything else that changes something outside the app needs its own design first.
- Treat all text from a source as untrusted: draw it as plain text.
- Keep files under 300 lines. New behavior comes with tests. Run `npm run verify` before pushing.
- Say what you tested and on what. An emulator run is not a headset test.

Maintainers also follow a private standards package. Ask a maintainer if a rule is unclear.
