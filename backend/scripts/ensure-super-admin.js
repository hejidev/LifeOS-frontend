require("dotenv").config();
const bcrypt = require("bcrypt");
const { prisma } = require("../dist/config/prisma");
const { assertStrongPassword } = require("../dist/lib/password-policy");

const arg = (name) => (process.argv.find((item) => item.startsWith(`--${name}=`)) || "").slice(name.length + 3);
const email = arg("email").trim().toLowerCase();
const name = arg("name").trim() || "Super Admin";
const confirmed = process.argv.includes("--yes");

async function main() {
  const password = process.env.NEW_ADMIN_PASSWORD || "";
  if (!email || !password) {
    throw new Error("Set $env:NEW_ADMIN_PASSWORD first, then run: node scripts/ensure-super-admin.js --email=you@example.com --name=\"Your Name\" [--yes]");
  }
  assertStrongPassword(password);

  console.log("Database host:", new URL(process.env.DATABASE_URL).hostname);
  const [users, admins] = await Promise.all([
    prisma.user.count(),
    prisma.user.count({ where: { role: { in: ["ADMIN", "SUPER_ADMIN"] } } }),
  ]);
  console.log(`Accounts in this database: ${users} (admins: ${admins})`);

  const existing = await prisma.user.findFirst({
    where: { email: { equals: email, mode: "insensitive" } },
    select: { id: true, email: true, role: true, isActive: true },
  });
  console.log(
    existing
      ? `Found ${existing.email} (${existing.role}, ${existing.isActive ? "active" : "disabled"}). Its password will be reset and it will become SUPER_ADMIN.`
      : `No account for ${email}. A new SUPER_ADMIN will be created.`
  );

  if (!confirmed) {
    console.log("Dry run. Add --yes to apply.");
    return;
  }

  const passwordHash = await bcrypt.hash(password, 12);
  if (existing) {
    await prisma.user.update({
      where: { id: existing.id },
      data: { passwordHash, role: "SUPER_ADMIN", isActive: true, emailVerified: true, provider: "CREDENTIALS", sessionVersion: { increment: 1 } },
    });
  } else {
    await prisma.user.create({
      data: { email, name, passwordHash, role: "SUPER_ADMIN", isActive: true, emailVerified: true, provider: "CREDENTIALS" },
    });
  }
  console.log("Done. Log in with that email and the password you set.");
}

main()
  .catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());