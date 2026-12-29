# 2. Terminals behind a passkey

**Context.** A headset reaches the app through a sign-in gateway on the internet. For reading pull requests, that sign-in is enough. A terminal can do anything its owner can, so a stolen sign-in or a mistake at the gateway would hand over the whole computer.

**Decision.** The computer running the server has its own lock, and only that computer decides whether it is open.

- **Passkeys.** Unlocking needs a passkey and proof of the person (fingerprint, face or PIN). A passkey works for one person at one address, so a copied page can't use it. Adding one needs a one-time code made on the computer itself.
- **Short and revocable.** It locks after 30 idle minutes or 8 hours. Locking, or removing the passkey, also stops a screen that is already being watched.
- **No connection to a shell.** The server only runs fixed tmux commands: list, read a screen, send one line of text or one of nine keys. It never attaches, so it can't resize or close anything. Nothing goes through a shell on the way.
- **Only this page can type.** A request must carry this exact page's origin and be JSON, and the cookie is never sent from another site.
- **Two presses.** Typing and keys are prepared first and sent by a second press elsewhere on the panel, so a stray pinch can't answer an agent.
- **A record.** Every unlock and send is noted on the computer, without the text.
- **Never in development mode at an address.** The development server hands out source files and has a history of holes.

**Consequences.** The passkey prompt can't appear inside VR, so you unlock before entering. Three risks remain:

- The gateway decrypts traffic. Someone who controlled the gateway itself could see an open terminal or change the page, and use the terminals once you unlock. It can't open the lock on its own.
- An unlocked headset someone else picks up is still unlocked. Lock it, or take it off and let it time out.
- Anyone who already controls your account on the computer can add their own passkey, but they have your terminals anyway.
