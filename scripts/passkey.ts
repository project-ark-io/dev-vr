import { defaultKeyFolder, KeyFile } from '../src/server/terminals/key-file.ts';

const file = new KeyFile(defaultKeyFolder());
const [command, number] = process.argv.slice(2);

if (command === 'add') {
  console.log(`Setup code: ${file.newCode()}`);
  console.log('Enter it in the app within 10 minutes. It adds one passkey.');
} else if (command === 'list') {
  const lines = file.passkeys.map(
    ({ user, host, createdAt }, index) => `${index + 1}. ${user} at ${host}, added ${createdAt}`,
  );
  console.log(lines.join('\n') || 'No passkeys yet.');
} else if (command === 'remove') {
  const passkey = file.passkeys[Number(number) - 1];
  if (passkey) file.remove(passkey.id);
  else process.exitCode = 1;
  console.log(passkey ? 'Removed. Anything it had open is locked.' : 'No passkey has that number.');
} else {
  console.log('Use: npm run passkey -- add | list | remove <number>');
  process.exitCode = 1;
}
