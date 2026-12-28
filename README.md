# Dev VR

A VR space for developers: see the pull requests about to merge, the agents working on them, and the systems each change affects.

![A made-up workspace as a map: glowing wireframe systems, wired to the ones they talk to](docs/space.png)

**Status: early development.** You can explore made-up systems in VR: open one to see its services and pull requests, then read a diff. It can't show real repos yet, and it hasn't been tried on a real headset.

## Set up

Needs Node.js 24 and Chrome.

```sh
npm run setup
npm run dev
```

Open http://localhost:5180. You can use it with a mouse and keyboard, or choose **Enter VR with a pretend headset** to move emulated hands and controllers. You need no accounts.

`npm start` runs the built version, without the pretend headset. The server only answers this computer unless you give it one more address.

## Use a real headset

A headset needs an HTTPS address, and the app has no login of its own. Put it behind a gateway that:

- signs people in, and replaces any `X-Gateway-User` header with the signed-in person's email
- sends requests for one address to port 5180 on this computer

Then start it with that address and open it in the headset's browser:

```sh
npm start -- --address vr.lab.example.com
```

`dev-gateway.json` holds the name and port for the maintainers' own gateway.

## Check your changes

| Check                              | Command              |
| ---------------------------------- | -------------------- |
| Format, lint, types and unit tests | `npm run verify`     |
| Chrome and pretend-headset tests   | `npm run test:space` |

Nothing is deployed; the app runs on your own computer.

## Use your own workspace

```sh
npm start -- --workspace /path/to/private/folder
```

The folder needs a `workspace.json`; copy [the sample](samples/workspace/workspace.json) to start. Its `systems` list says which repos and service groups belong together; anything left out appears under "Everything else". Keep it outside this repo. Only sample adapters exist so far, so it can't show real repos yet.

Add other names that must stay private to a `private-names.txt` beside it, one per line. Pushes from this checkout are then blocked if a commit contains any of them. See [the decision](docs/adr/0001-private-workspaces.md).

## How it will work

- **Systems as a map.** Each system is a node. Open it to see its services, how they connect, and its pull requests.
- **Pull requests first.** Browse what's open, see checks, reviews and conflicts, and read the diff.
- **Agents beside them.** See which coding agent is on which branch, and which is waiting for you.
- **Systems for context.** See which services a change affects, and whether merged work is live.

It will run in a headset's browser using WebXR, with a small server on your own computer. Your credentials stay on that computer.

The app won't be tied to one company, cloud or agent. Adapters connect each source, and you describe your own repos and systems in a private config file.

Read [the general model](docs/model.md) for how clouds fit, and [AGENTS.md](AGENTS.md) before contributing.

## License

[MIT](LICENSE)
