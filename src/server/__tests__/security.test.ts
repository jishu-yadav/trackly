import { describe, it, expect } from "vitest";
import {
  IN_APP_LLM_BLOCKED_TOOLS,
  toGeminiFunctionDeclarations,
} from "@/server/ai/agent.service";
import { escapeCsvCell } from "@/lib/csv";
import { checkRateLimit } from "@/server/rate-limit";
import { handleApiError } from "@/server/http";

describe("Security Hardening Regression Suite", () => {
  it("architecturally blocks direct ledger mutation tools from in-app Gemini declarations (HITL enforcement)", () => {
    const declarations = toGeminiFunctionDeclarations();
    const names = new Set(declarations.map((d) => d.name));

    expect(IN_APP_LLM_BLOCKED_TOOLS.has("commit_transaction")).toBe(true);
    expect(IN_APP_LLM_BLOCKED_TOOLS.has("update_transaction")).toBe(true);
    expect(IN_APP_LLM_BLOCKED_TOOLS.has("void_transaction")).toBe(true);

    expect(names.has("commit_transaction")).toBe(false);
    expect(names.has("update_transaction")).toBe(false);
    expect(names.has("void_transaction")).toBe(false);
    expect(names.has("propose_transaction")).toBe(true);
  });

  it("neutralizes spreadsheet formula injection (DDE / CSV Injection) in CSV exports", () => {
    expect(escapeCsvCell("=CMD|' /C calc'!A0")).toBe("'=CMD|' /C calc'!A0");
    expect(escapeCsvCell("+1+1")).toBe("'+1+1");
    expect(escapeCsvCell("-2+3")).toBe("'-2+3");
    expect(escapeCsvCell("@SUM(A1:A5)")).toBe("'@SUM(A1:A5)");
    expect(escapeCsvCell("=HYPERLINK(\"http://evil\",\"click\")")).toBe(
      "\"'=HYPERLINK(\"\"http://evil\"\",\"\"click\"\")\""
    );
    expect(escapeCsvCell("Blinkit Groceries")).toBe("Blinkit Groceries");
  });

  it("enforces sliding-window rate limits cleanly", () => {
    const key = `test:rl:${Date.now()}`;
    expect(checkRateLimit(key, 2, 60_000).allowed).toBe(true);
    expect(checkRateLimit(key, 2, 60_000).allowed).toBe(true);
    const blocked = checkRateLimit(key, 2, 60_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
  });

  it("sanitizes internal Prisma/DB errors without leaking schema details", async () => {
    const fakePrismaErr = new Error("Invalid `prisma.budget.create()` invocation: P2003 Foreign key constraint failed");
    fakePrismaErr.name = "PrismaClientKnownRequestError";
    const res = handleApiError(fakePrismaErr);
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.error).toBe("A database error occurred.");
  });
});
