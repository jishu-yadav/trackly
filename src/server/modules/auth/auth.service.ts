import crypto from "crypto";
import { cookies, headers } from "next/headers";
import { PrismaClient } from "@prisma/client";
import { prisma } from "@/server/db/prisma";
import {
  DEFAULT_EXPENSE_CATEGORIES,
  DEFAULT_INCOME_CATEGORIES,
} from "@/lib/categories-preset";

const SESSION_COOKIE_NAME = "paisatrack_session";
const SESSION_TTL_DAYS = 30;

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, originalHex] = parts;
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  const originalBuf = Buffer.from(originalHex, "hex");
  if (derivedBuf.length !== originalBuf.length) return false;
  return crypto.timingSafeEqual(derivedBuf, originalBuf);
}

function hashSessionToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export async function createApiToken(userId: string, name: string) {
  const rawSecret = `trk_${crypto.randomBytes(24).toString("hex")}`;
  const tokenHash = hashSessionToken(rawSecret);
  const tokenPrefix = rawSecret.slice(0, 12);

  const record = await prisma.apiToken.create({
    data: {
      userId,
      name: name.trim() || "MCP Client Token",
      tokenHash,
      tokenPrefix,
    },
  });

  return {
    id: record.id,
    name: record.name,
    tokenPrefix: record.tokenPrefix,
    createdAt: record.createdAt.toISOString(),
    // Plaintext token returned ONCE at creation time
    token: rawSecret,
  };
}

export async function authenticateBearerToken(
  rawToken: string,
  db: PrismaClient = prisma
) {
  if (!rawToken.startsWith("trk_")) return null;
  const tokenHash = hashSessionToken(rawToken);
  const record = await db.apiToken.findUnique({
    where: { tokenHash },
    include: {
      user: {
        select: {
          id: true,
          email: true,
          name: true,
          currency: true,
          createdAt: true,
        },
      },
    },
  });
  if (!record || record.revokedAt) return null;

  // Non-blocking lastUsedAt update
  db.apiToken
    .update({ where: { id: record.id }, data: { lastUsedAt: new Date() } })
    .catch(() => {});

  return record.user;
}

/**
 * Seeds default India-first expense & income categories, system equity accounts,
 * and starter financial accounts for a newly registered user.
 */
export async function bootstrapNewUser(db: PrismaClient, userId: string) {
  // System equity accounts
  await db.ledgerAccount.createMany({
    data: [
      {
        userId,
        kind: "EQUITY",
        name: "Opening Balances",
        isSystem: true,
        systemKey: "OPENING_BALANCES",
      },
      {
        userId,
        kind: "EQUITY",
        name: "Reconciliation Adjustments",
        isSystem: true,
        systemKey: "ADJUSTMENTS",
      },
    ],
  });

  // Default Expense & Income categories (each backed 1:1 by a LedgerAccount)
  const allPresets = [...DEFAULT_EXPENSE_CATEGORIES, ...DEFAULT_INCOME_CATEGORIES];
  for (const preset of allPresets) {
    const ledgerAccount = await db.ledgerAccount.create({
      data: {
        userId,
        kind: preset.type,
        name: preset.name,
      },
    });
    await db.category.create({
      data: {
        userId,
        ledgerAccountId: ledgerAccount.id,
        name: preset.name,
        type: preset.type,
        icon: preset.icon,
        color: preset.color,
        isDefault: true,
        sortOrder: preset.sortOrder,
      },
    });
  }

  // Starter financial accounts so a brand-new user can log expenses immediately
  const starterAccounts = [
    { name: "Primary Bank (UPI)", institution: "Bank", accountType: "SAVINGS" },
    { name: "Cash Wallet", institution: "Cash", accountType: "CASH" },
  ];
  for (const acc of starterAccounts) {
    const ledger = await db.ledgerAccount.create({
      data: { userId, kind: "ASSET", name: acc.name },
    });
    await db.financialAccount.create({
      data: {
        userId,
        ledgerAccountId: ledger.id,
        name: acc.name,
        institution: acc.institution,
        accountType: acc.accountType,
      },
    });
  }
}

export async function createSession(userId: string): Promise<string> {
  const rawToken = crypto.randomBytes(32).toString("hex");
  const tokenHash = hashSessionToken(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);

  await prisma.session.create({
    data: { id: tokenHash, userId, expiresAt },
  });

  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });

  return rawToken;
}

export async function destroySession() {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (rawToken) {
    const tokenHash = hashSessionToken(rawToken);
    await prisma.session.deleteMany({ where: { id: tokenHash } });
  }
  cookieStore.delete(SESSION_COOKIE_NAME);
}

export async function getSessionUser() {
  // 1. Check Bearer API Token (for MCP & external API clients)
  try {
    const headerStore = await headers();
    const authHeader = headerStore.get("authorization");
    if (authHeader?.startsWith("Bearer ")) {
      const token = authHeader.slice(7).trim();
      const tokenUser = await authenticateBearerToken(token);
      if (tokenUser) return tokenUser;
    }
  } catch {
    // headers() unavailable outside request context
  }

  // 2. Fall back to HTTP-only browser session cookie
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!rawToken) return null;

  const tokenHash = hashSessionToken(rawToken);
  const session = await prisma.session.findUnique({
    where: { id: tokenHash },
    include: {
      user: {
        select: {
          id: true,
          email: true,
          name: true,
          currency: true,
          createdAt: true,
        },
      },
    },
  });

  if (!session || session.expiresAt < new Date()) {
    if (session) {
      await prisma.session.deleteMany({ where: { id: tokenHash } });
    }
    return null;
  }

  return session.user;
}

export async function requireUser() {
  const user = await getSessionUser();
  if (!user) {
    throw new Error("UNAUTHORIZED");
  }
  return user;
}
