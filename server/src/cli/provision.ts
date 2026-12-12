import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { execute, queryOne, closePool } from '../db/pool';
import { hashPassword } from '../lib/auth';

interface Args {
  email?: string;
  password?: string;
  name?: string;
}

function parseArgs(argv: string[]): Args {
  const out: Args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--email') out.email = argv[++i];
    else if (arg === '--password') out.password = argv[++i];
    else if (arg === '--name') out.name = argv[++i];
    else if (arg.startsWith('--email=')) out.email = arg.slice('--email='.length);
    else if (arg.startsWith('--password=')) out.password = arg.slice('--password='.length);
    else if (arg.startsWith('--name=')) out.name = arg.slice('--name='.length);
  }
  return out;
}

async function promptMissing(args: Args): Promise<Required<Args>> {
  const rl = readline.createInterface({ input, output });
  try {
    const email = (args.email || process.env.SUPER_ADMIN_EMAIL || (await rl.question('Super Admin email: '))).trim().toLowerCase();
    const name = (args.name || process.env.SUPER_ADMIN_NAME || (await rl.question('Super Admin name: '))).trim();
    const envPassword = args.password || process.env.SUPER_ADMIN_PASSWORD;
    const password = envPassword || (await rl.question('Super Admin password (min 12 chars): '));
    return { email, name: name || 'Super Admin', password };
  } finally {
    rl.close();
  }
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const { email, name, password } = await promptMissing(args);

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw new Error('A valid email address is required');
  if (password.length < 12) throw new Error('Password must be at least 12 characters');

  const role = await queryOne<{ id: number }>("SELECT id FROM roles WHERE `key` = 'super_admin'");
  if (!role) throw new Error('Roles are not seeded. Run `npm run migrate` first.');

  const hash = await hashPassword(password);
  const existing = await queryOne<{ id: number }>('SELECT id FROM users WHERE email = ?', [email]);

  if (existing) {
    await execute(
      'UPDATE users SET name = ?, password_hash = ?, role_id = ?, is_active = 1, must_change_password = 0, failed_login_attempts = 0, locked_until = NULL, updated_at = UTC_TIMESTAMP(3) WHERE id = ?',
      [name, hash, role.id, existing.id],
    );
    // eslint-disable-next-line no-console
    console.log(`Updated Super Admin: ${email}`);
  } else {
    await execute(
      'INSERT INTO users (email, name, password_hash, role_id, is_active, must_change_password, created_at, updated_at) VALUES (?, ?, ?, ?, 1, 0, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))',
      [email, name, hash, role.id],
    );
    // eslint-disable-next-line no-console
    console.log(`Created Super Admin: ${email}`);
  }
  // eslint-disable-next-line no-console
  console.log('Sign in at the admin app with this email and password. Change it from the account menu once signed in.');
  await closePool();
}

main().catch(async (err) => {
  // eslint-disable-next-line no-console
  console.error('[provision] failed:', err instanceof Error ? err.message : err);
  await closePool().catch(() => undefined);
  process.exit(1);
});
