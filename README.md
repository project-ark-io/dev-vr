# Dev VR

A VR space for developers: see the pull requests about to merge, the agents working on them, and the systems each change affects.

**Status: early development.** The data model, sample workspace and local server work. There is no VR space yet.

## Set up

Needs Node.js 24.

```sh
npm run setup
npm start
```

Then open http://localhost:5180/api/workspace. It shows a made-up workspace, so you need no accounts.

To check a change, run `npm run verify`. Nothing is deployed; the app runs on your own computer.

## Use your own workspace

```sh
npm start -- --workspace /path/to/private/folder
```

The folder needs a `workspace.json`; copy [the sample](samples/workspace/workspace.json) to start. Keep it outside this repo. Only sample adapters exist so far, so it can't show real repos yet.

Add other names that must stay private to a `private-names.txt` beside it, one per line. Pushes from this checkout are then blocked if a commit contains any of them. See [the decision](docs/adr/0001-private-workspaces.md).

## How it will work

- **Pull requests first.** Browse what's open, see checks, reviews and conflicts, and read the diff.
- **Agents beside them.** See which coding agent is on which branch, and which is waiting for you.
- **Systems for context.** See which services a change affects, and whether merged work is live.

It will run in a headset's browser using WebXR, with a small server on your own computer. Your credentials stay on that computer.

The app won't be tied to one company, cloud or agent. Adapters connect each source, and you describe your own repos and systems in a private config file.

Read [the general model](docs/model.md) for how clouds fit, and [AGENTS.md](AGENTS.md) before contributing.

## License

[MIT](LICENSE)
