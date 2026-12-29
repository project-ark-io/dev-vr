# 1. Keep real workspaces out of this repo

**Context.** The app is public so it can be used at different companies. The repos and systems it shows are private.

**Decision.** Everything about a real setup lives in a private folder, chosen with `--workspace`. The app opens one only when the pre-push check is on. That check reads names from the private folders listed in the untracked `.private-workspaces` file and blocks commits that contain them.

**Consequences.** Tests and demos use the made-up sample workspace only. The check runs on each maintainer's computer, not in CI, because CI would need the private names. A repo with an ordinary name such as "functions" would block every push, so `common-words.txt` in the private folder can excuse single plain words. It finds known names, so it can miss something new. `git push --no-verify` skips it.
