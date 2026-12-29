import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/server/db/prisma";
import { requireUser } from "@/server/modules/auth/auth.service";
import { createFinancialAccount } from "@/server/modules/accounts/accounts.service";
import { parseRupeesToPaise } from "@/lib/money";
import { handleApiError, jsonOk } from "@/server/http";

const CreateAccountSchema = z.object({
  name: z.string().trim().min(1, "Account name is required").max(80),
  institution: z.string().trim().max(80).optional(),
  accountType: z.enum([
    "SAVINGS",
    "SALARY",
    "CURRENT",
    "CASH",
    "DIGITAL_WALLET",
    "CREDIT_CARD",
    "INVESTMENT",
  ]),
  openingBalance: z.union([z.string(), z.number()]).optional(),
  creditLimit: z.union([z.string(), z.number()]).optional(),
  billingCycleDay: z.number().int().min(1).max(28).optional(),
  paymentDueDay: z.number().int().min(1).max(28).optional(),
});

export async function GET() {
  try {
    const user = await requireUser();
    const accounts = await prisma.financialAccount.findMany({
      where: { userId: user.id, status: "ACTIVE" },
      include: { ledgerAccount: true },
      orderBy: [{ accountType: "asc" }, { name: "asc" }],
    });

    return jsonOk({
      accounts: accounts.map((a) => {
        const balance = a.ledgerAccount.cachedBalancePaise;
        const creditLimit = a.creditLimitPaise ?? 0n;
        const availableCredit =
          a.accountType === "CREDIT_CARD"
            ? creditLimit - balance > 0n
              ? creditLimit - balance
              : 0n
            : null;
        return {
          id: a.id,
          name: a.name,
          institution: a.institution,
          accountType: a.accountType,
          kind: a.ledgerAccount.kind,
          balancePaise: balance.toString(),
          creditLimitPaise: a.creditLimitPaise ? a.creditLimitPaise.toString() : null,
          availableCreditPaise: availableCredit !== null ? availableCredit.toString() : null,
          billingCycleDay: a.billingCycleDay,
          paymentDueDay: a.paymentDueDay,
          status: a.status,
        };
      }),
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser();
    const body = CreateAccountSchema.parse(await req.json());

    const openingBalancePaise =
      body.openingBalance !== undefined && body.openingBalance !== ""
        ? parseRupeesToPaise(body.openingBalance)
        : 0n;
    const creditLimitPaise =
      body.creditLimit !== undefined && body.creditLimit !== ""
        ? parseRupeesToPaise(body.creditLimit)
        : null;

    const created = await createFinancialAccount(prisma, {
      userId: user.id,
      name: body.name,
      institution: body.institution,
      accountType: body.accountType,
      openingBalancePaise,
      creditLimitPaise,
      billingCycleDay: body.billingCycleDay,
      paymentDueDay: body.paymentDueDay,
    });

    return jsonOk(
      {
        account: {
          id: created.id,
          name: created.name,
          institution: created.institution,
          accountType: created.accountType,
          kind: created.ledgerAccount.kind,
          balancePaise: created.ledgerAccount.cachedBalancePaise.toString(),
          creditLimitPaise: created.creditLimitPaise
            ? created.creditLimitPaise.toString()
            : null,
          billingCycleDay: created.billingCycleDay,
          paymentDueDay: created.paymentDueDay,
        },
      },
      201
    );
  } catch (err) {
    return handleApiError(err);
  }
}
