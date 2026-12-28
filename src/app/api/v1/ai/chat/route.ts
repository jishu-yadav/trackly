import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/server/db/prisma";
import { requireUser } from "@/server/modules/auth/auth.service";
import { runFinanceAgent } from "@/server/ai/agent.service";
import { handleApiError, jsonOk } from "@/server/http";
import { checkRateLimit } from "@/server/rate-limit";

const ChatPostSchema = z.object({
  message: z.string().trim().min(1).max(2000),
  threadId: z.string().optional(),
  locale: z.string().max(16).optional(),
});

export async function GET() {
  try {
    const user = await requireUser();
    const thread = await prisma.chatThread.findFirst({
      where: { userId: user.id },
      orderBy: { updatedAt: "desc" },
      include: {
        messages: { orderBy: { createdAt: "asc" }, take: 50 },
      },
    });

    const proposalIds = (thread?.messages ?? [])
      .map((m) => m.proposalId)
      .filter((id): id is string => Boolean(id));

    const proposals = proposalIds.length
      ? await prisma.pendingProposal.findMany({
          where: { id: { in: proposalIds }, userId: user.id },
        })
      : [];

    const proposalMap = new Map(
      proposals.map((p) => [
        p.id,
        {
          id: p.id,
          status: p.status,
          payload: JSON.parse(p.payloadJson),
          duplicateWarning: p.duplicateWarning,
          committedTransactionId: p.committedTransactionId,
        },
      ])
    );

    const recentRuns = await prisma.agentRunLog.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      take: 12,
    });

    return jsonOk({
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      model: process.env.GEMINI_API_KEY?.trim()
        ? process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite"
        : "trackly-deterministic-v1",
      threadId: thread?.id ?? null,
      messages: (thread?.messages ?? []).map((m) => ({
        id: m.id,
        role: m.role,
        content: m.content,
        toolTraces: JSON.parse(m.toolCallsJson || "[]"),
        proposal: m.proposalId ? proposalMap.get(m.proposalId) ?? null : null,
        createdAt: m.createdAt.toISOString(),
      })),
      recentRuns: recentRuns.map((r) => ({
        id: r.id,
        source: r.source,
        provider: r.provider,
        model: r.model,
        toolNames: JSON.parse(r.toolNames || "[]"),
        latencyMs: r.latencyMs,
        status: r.status,
        createdAt: r.createdAt.toISOString(),
      })),
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser();
    const rl = checkRateLimit(`ai:chat:${user.id}`, 25, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "AI rate limit reached. Please wait a few seconds before sending another message." },
        { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
      );
    }
    const body = ChatPostSchema.parse(await req.json());
    const result = await runFinanceAgent(
      prisma,
      user.id,
      body.message,
      body.threadId,
      body.locale
    );
    return jsonOk(result);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE() {
  try {
    const user = await requireUser();
    const thread = await prisma.chatThread.create({
      data: { userId: user.id, title: "New Conversation" },
    });
    return jsonOk({ threadId: thread.id });
  } catch (err) {
    return handleApiError(err);
  }
}
