import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/server/db/prisma";
import { requireUser } from "@/server/modules/auth/auth.service";
import { executeFinancialTool, FINANCIAL_TOOLS } from "@/server/ai/tools";
import { checkRateLimit, getClientIp } from "@/server/rate-limit";

const MCP_SERVER_INFO = {
  name: "trackly-finance-mcp",
  version: "1.0.0",
};

const MCP_PROMPTS = [
  {
    name: "daily_expense_checkin",
    description:
      "Guided daily expense check-in: asks the user what they spent today across groceries, dining, petrol, travel, bills, household & gifting, clarifies payment method/account if missing, proposes transactions for confirmation, and summarizes updated spending.",
    arguments: [],
  },
  {
    name: "monthly_spending_review",
    description:
      "Runs a complete month-over-month variance check, anomaly scan, recurring bills audit, and month-end budget forecast.",
    arguments: [],
  },
];

function rpcResult(id: unknown, result: unknown) {
  return NextResponse.json({ jsonrpc: "2.0", id: id ?? null, result });
}

function rpcError(id: unknown, code: number, message: string, status = 200) {
  return NextResponse.json(
    { jsonrpc: "2.0", id: id ?? null, error: { code, message } },
    { status }
  );
}

/**
 * GET /api/mcp — Discovery metadata for Streamable HTTP MCP clients.
 */
export async function GET() {
  return NextResponse.json({
    ...MCP_SERVER_INFO,
    protocol: "MCP Streamable HTTP (JSON-RPC 2.0)",
    auth: "Authorization: Bearer trk_... (generate in Trackly → AI & MCP Settings)",
    toolsCount: FINANCIAL_TOOLS.length,
    promptsCount: MCP_PROMPTS.length,
  });
}

/**
 * POST /api/mcp — Standards-compliant JSON-RPC 2.0 MCP endpoint.
 * Shares the exact same validated financial tool registry as the in-app AI Assistant.
 */
export async function POST(req: NextRequest) {
  const ip = getClientIp(req.headers);
  const rl = checkRateLimit(`mcp:${ip}`, 60, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { jsonrpc: "2.0", id: null, error: { code: -32005, message: "Rate limit exceeded" } },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  let body: { jsonrpc?: string; id?: unknown; method?: string; params?: Record<string, unknown> };
  try {
    body = await req.json();
  } catch {
    return rpcError(null, -32700, "Parse error: invalid JSON", 400);
  }

  const { id, method, params } = body;

  // Initialize & ping work without auth so MCP clients can handshake cleanly
  if (method === "initialize") {
    return rpcResult(id, {
      protocolVersion: "2024-11-05",
      serverInfo: MCP_SERVER_INFO,
      capabilities: {
        tools: {},
        prompts: {},
      },
    });
  }

  if (method === "notifications/initialized") {
    return new NextResponse(null, { status: 202 });
  }

  if (method === "ping") {
    return rpcResult(id, {});
  }

  // Authenticate via Personal API Token (Authorization: Bearer trk_...) or session cookie
  let user;
  try {
    user = await requireUser();
  } catch {
    return rpcError(
      id,
      -32001,
      "Unauthorized. Provide Authorization: Bearer trk_... header generated in Trackly Settings.",
      401
    );
  }

  if (method === "tools/list") {
    return rpcResult(id, {
      tools: FINANCIAL_TOOLS.map((t) => ({
        name: t.name,
        description: t.description,
        inputSchema: t.parameters,
      })),
    });
  }

  if (method === "prompts/list") {
    return rpcResult(id, { prompts: MCP_PROMPTS });
  }

  if (method === "prompts/get") {
    const promptName = String(params?.name ?? "");
    if (promptName === "daily_expense_checkin") {
      return rpcResult(id, {
        description: MCP_PROMPTS[0].description,
        messages: [
          {
            role: "user",
            content: {
              type: "text",
              text: "Walk me through a quick daily expense check-in for today. First inspect my accounts & categories with get_accounts_and_categories, then ask me what I spent today (groceries, dining, petrol, flights/travel, bills, household, gifting, etc.). For each expense I mention, clarify any missing account or payment method, call propose_transaction, show me a clean summary, and only call commit_transaction after I confirm.",
            },
          },
        ],
      });
    }
    if (promptName === "monthly_spending_review") {
      return rpcResult(id, {
        description: MCP_PROMPTS[1].description,
        messages: [
          {
            role: "user",
            content: {
              type: "text",
              text: "Run a complete monthly spending review using compare_monthly_expenses, detect_spending_anomalies, forecast_month_end_spend, find_recurring_transactions, and get_budget_status. Explain where my money went with exact ₹ INR figures.",
            },
          },
        ],
      });
    }
    return rpcError(id, -32602, `Unknown prompt: ${promptName}`);
  }

  if (method === "tools/call") {
    const toolName = String(params?.name ?? "");
    const toolArgs = (params?.arguments ?? {}) as Record<string, unknown>;
    const t0 = Date.now();
    try {
      const result = await executeFinancialTool(prisma, user.id, toolName, toolArgs);
      await prisma.agentRunLog.create({
        data: {
          userId: user.id,
          source: "MCP",
          provider: "mcp",
          model: "external-mcp-client",
          toolNames: JSON.stringify([toolName]),
          latencyMs: Date.now() - t0,
          status: "OK",
        },
      });
      return rpcResult(id, {
        content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
        structuredContent: result,
      });
    } catch (err) {
      await prisma.agentRunLog.create({
        data: {
          userId: user.id,
          source: "MCP",
          provider: "mcp",
          model: "external-mcp-client",
          toolNames: JSON.stringify([toolName]),
          latencyMs: Date.now() - t0,
          status: "ERROR",
        },
      });
      return rpcResult(id, {
        isError: true,
        content: [
          {
            type: "text",
            text: err instanceof Error ? err.message : "Tool execution failed",
          },
        ],
      });
    }
  }

  return rpcError(id, -32601, `Method not found: ${method}`);
}
