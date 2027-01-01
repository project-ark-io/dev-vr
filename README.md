# Dev VR

A VR space for developers: see the pull requests about to merge, the agents working on them, and the systems each change affects.

![A made-up workspace as a map: glowing wireframe systems, with the repos that ship to each one underneath](docs/space.png)

**Status: early development.** You can explore systems in VR: see which repos ship to which services, what is waiting to ship, how busy each service was over the last day, and read a pull request's diff. It reads GitHub, Google Cloud and AWS. You can also read and type into tmux terminals behind a passkey. The AWS part has only been tested with made-up data, not a real account. Agents are not built yet. It hasn't been tried on a real headset.

## Set up

Needs Node.js 24 and Chrome.

```sh
npm run setup
npm run dev
```

Open http://localhost:5180. You can use it with a mouse and keyboard, or choose **Enter VR with a pretend headset** to move emulated hands and controllers. You need no accounts.

`npm start` runs the built version, without the pretend headset. The server only answers this computer unless you give it one more address.

## Use a real headset

A headset needs an HTTPS address, and the app has no login of its own except the [lock on terminals](#terminals). Put it behind a gateway that:

- signs people in, and replaces any `X-Gateway-User` header with the signed-in person's email
- sends requests for one address to port 5180 on this computer

Then start it with that address and open it in the headset's browser:

```sh
npm start -- --address vr.lab.example.com
```

`dev-gateway.json` holds the name and port for the maintainers' own gateway.

## Terminals

A terminal can do anything you can, so signing in at the gateway is not enough. This computer has its own lock, opened with a passkey: your fingerprint, face or PIN. Keep it on your phone and use it to unlock the headset. Each passkey works for one person at one address.

1. On this computer, run `npm run passkey -- add` to get a one-time code. It works for 10 minutes.
2. On your phone, open the app's address with `/approve` on the end, such as `https://vr.lab.example.com/approve`, and enter the code.
3. In VR, open **Terminals** and choose **Unlock**. It shows a number.
4. Enter that number on your phone, on the same page. Only ever enter a number you can see in your own headset.

To unlock a device with a passkey of its own, enter the setup code on the app's main page instead, then choose **Unlock terminals**.

They lock again after 30 minutes without use, after 8 hours, when you choose **Lock terminals**, and when the server restarts. Typing and keys are only prepared at first; a second press sends them.

With a real keyboard, open a terminal and choose **Live keyboard**. Every key then goes straight to it, including Ctrl, Alt, Tab and Escape. **Stop typing** or Ctrl+Shift+Enter ends it, and so does leaving the terminal, hiding the page, taking the headset off, or a lost connection. Some shortcuts stay with the browser, such as those with ⌘ and, in most browsers, Ctrl+W. Shift+Enter is sent as Alt+Enter, which many programs read as a new line. Only one line can be pasted at a time. Whether a headset's browser passes on a paired keyboard's keys inside VR hasn't been checked yet.

`npm run passkey -- list` shows your passkeys, and `remove <number>` removes one and locks whatever it had open. `~/.config/dev-vr/activity.log` records each unlock, each time something is sent, and when live typing starts and stops, but never the text. [Why it works this way](docs/adr/0002-terminals-behind-a-passkey.md).

To turn terminals on, add `"terminals": { "adapter": "tmux", "settings": {} }` to your `workspace.json`.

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

The folder needs a `workspace.json`; copy [the sample](samples/workspace/workspace.json) to start. Its `systems` list says which repos and service groups belong together; anything left out appears under "Everything else". Keep it outside this repo.

It can use these sources. All but `tmux` only ever read:

| Adapter        | Reads                                                                                          | Signs in with |
| -------------- | ---------------------------------------------------------------------------------------------- | ------------- |
| `github`       | Pull requests, workflow runs, commits                                                          | `gh`          |
| `google-cloud` | Cloud Run, functions, App Engine, Hosting, Firestore, names of file storage, and their traffic | `gcloud`      |
| `aws`          | ECS, Lambda, CloudFront, DynamoDB, RDS, SQS, SNS, names of S3 buckets, and their traffic       | `aws`         |
| `tmux`         | Open terminals, and types into them once unlocked                                              | Nothing       |

To add an AWS account, see [Use AWS](docs/aws.md).

While the space is open it reads traffic again every two minutes, and pull requests and shipping every five. If that fails, it keeps the last data and says how old it is. Fireflies circling a plant show how busy the last hour was.

### What the plants mean

| You see                | It is                                                         |
| ---------------------- | ------------------------------------------------------------- |
| A whole plant          | A system: one branch for each service, one root for each repo |
| Roots                  | A repo, which feeds the services it ships to                  |
| A stem, leaf or flower | A server, a function or a website                             |
| A bulb, water or soil  | A database, a queue or file storage                           |
| A seed                 | Any other service                                             |
| A watering can         | Terminals                                                     |

Plants show how well they are tended. Roots show whichever is worse: commits waiting to ship, or an open pull request nobody has touched.

| Condition | A service      | A repo                                                      |
| --------- | -------------- | ----------------------------------------------------------- |
| Thriving  | Healthy        | Fewer than 5 commits waiting, pull requests under 2 weeks   |
| Wilting   | Degraded       | 5 commits waiting, or a pull request untouched for 2 weeks  |
| Rotting   | Down           | 20 commits waiting, or a pull request untouched for 6 weeks |
| Gray      | Health unknown | Something couldn't be checked                               |

Point at a plant to see why it isn't thriving. **Tend**, or the T key, lists everything wilting or rotting, worst first; choose a row to go straight to it. It also says how many things couldn't be checked.

A system shows at most 10 branches and 10 roots, worst first. A repo whose shipping isn't tracked is judged by its pull requests alone.

Its `connections` list says which services call each other, since no cloud reports that. Its `ships` list says which repo ships to which services. Add the `pipeline` (the workflow's file name) to find the live version from its runs. Services can also name their own version with a `source-commit` label or tag. Without either, the app says "Version not recorded" and counts the commits made since the service last changed.

Add other names that must stay private to a `private-names.txt` beside it, one per line. Pushes from this checkout are then blocked if a commit contains any of them. See [the decision](docs/adr/0001-private-workspaces.md).

## How it will work

- **Systems as a map.** Each system is a node, with its repos underneath. Open it to see which services each repo ships to, and how they connect.
- **Pull requests first.** Browse what's open, see checks, reviews and conflicts, and read the diff.
- **Agents beside them.** See which coding agent is on which branch, and which is waiting for you.
- **Systems for context.** See which services a change affects, and whether merged work is live.

It will run in a headset's browser using WebXR, with a small server on your own computer. Your credentials stay on that computer.

The app won't be tied to one company, cloud or agent. Adapters connect each source, and you describe your own repos and systems in a private config file.

Read [the general model](docs/model.md) for how clouds fit, and [AGENTS.md](AGENTS.md) before contributing.

## License

[MIT](LICENSE)
