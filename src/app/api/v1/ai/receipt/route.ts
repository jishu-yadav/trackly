import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/server/db/prisma";
import { requireUser } from "@/server/modules/auth/auth.service";
import {
  MAX_RECEIPT_BYTES,
  processReceiptScan,
} from "@/server/ai/receipt.service";
import { handleApiError, jsonOk } from "@/server/http";
import { checkRateLimit } from "@/server/rate-limit";

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser();
    const rl = checkRateLimit(`ai:receipt:${user.id}`, 12, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "Too many receipt scans. Please wait a minute before scanning another." },
        { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
      );
    }

    const contentType = req.headers.get("content-type") ?? "";
    if (!contentType.includes("multipart/form-data")) {
      return NextResponse.json(
        { error: "Expected multipart/form-data with a receipt image file." },
        { status: 400 }
      );
    }

    const formData = await req.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Please attach a receipt image file." },
        { status: 400 }
      );
    }

    if (file.size === 0) {
      return NextResponse.json(
        { error: "Uploaded image file is empty." },
        { status: 400 }
      );
    }
    if (file.size > MAX_RECEIPT_BYTES) {
      return NextResponse.json(
        { error: "Receipt image is too large (maximum 6 MB)." },
        { status: 400 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const rawMode = formData.get("mode");
    const mode = rawMode === "prefill" ? "prefill" : "chat";
    const threadId =
      typeof formData.get("threadId") === "string"
        ? String(formData.get("threadId")).trim() || undefined
        : undefined;
    const locale =
      typeof formData.get("locale") === "string"
        ? String(formData.get("locale")).trim().slice(0, 16)
        : undefined;
    const userNote =
      typeof formData.get("note") === "string"
        ? String(formData.get("note")).trim().slice(0, 300)
        : undefined;

    const result = await processReceiptScan(prisma, user.id, {
      buffer,
      mimeType: file.type,
      fileName: file.name,
      userNote,
      threadId,
      locale,
      mode,
    });

    return jsonOk(result);
  } catch (err) {
    return handleApiError(err);
  }
}
