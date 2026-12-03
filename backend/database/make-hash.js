// Generates real bcryptjs (cost 10) password hashes for seed.sql
const bcrypt = require('bcryptjs');

const SALT_ROUNDS = 10;

async function main() {
  const managerHash = await bcrypt.hash('manager123', SALT_ROUNDS);
  const studentHash = await bcrypt.hash('student123', SALT_ROUNDS);

  console.log('manager123 =>', managerHash);
  console.log('student123 =>', studentHash);
}

main().catch((err) => {
  console.error('Failed to generate hashes:', err);
  process.exit(1);
});
