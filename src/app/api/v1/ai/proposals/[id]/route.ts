import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/server/db/prisma";
import { requireUser } from "@/server/modules/auth/auth.service";
import { executeFinancialTool } from "@/server/ai/tools";
import { handleApiError, jsonOk } from "@/server/http";

const ProposalActionSchema = z.object({
  action: z.enum(["APPROVE", "REJECT"]),
  forceDuplicate: z.boolean().optional(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireUser();
    const { id } = await context.params;
    const body = ProposalActionSchema.parse(await req.json());

    const proposal = await prisma.pendingProposal.findFirst({
      where: { id, userId: user.id },
    });
    if (!proposal) {
      return jsonOk({ error: "Proposal not found." }, 404);
    }

    if (body.action === "REJECT") {
      await prisma.pendingProposal.update({
        where: { id: proposal.id },
        data: { status: "REJECTED", resolvedAt: new Date() },
      });
      return jsonOk({ status: "REJECTED", proposalId: proposal.id });
    }

    const result = await executeFinancialTool(prisma, user.id, "commit_transaction", {
      proposalId: proposal.id,
      forceDuplicate: body.forceDuplicate ?? true,
    });
    return jsonOk(result);
  } catch (err) {
    return handleApiError(err);
  }
}
