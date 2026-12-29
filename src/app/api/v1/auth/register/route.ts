import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/server/db/prisma";
import {
  bootstrapNewUser,
  createSession,
  hashPassword,
} from "@/server/modules/auth/auth.service";
import { handleApiError, jsonOk } from "@/server/http";
import { checkRateLimit, getClientIp } from "@/server/rate-limit";

const RegisterSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(80),
  email: z.string().trim().email("Please enter a valid email address").toLowerCase(),
  password: z.string().min(8, "Password must be at least 8 characters").max(128),
});

export async function POST(req: NextRequest) {
  try {
    if (process.env.ALLOW_SIGNUPS === "false") {
      return NextResponse.json(
        { error: "New registrations are currently disabled on this server." },
        { status: 403 }
      );
    }

    const ip = getClientIp(req.headers);
    const rl = checkRateLimit(`auth:register:${ip}`, 8, 3_600_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "Too many registration attempts. Please try again later." },
        { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
      );
    }

    const body = RegisterSchema.parse(await req.json());
    const existing = await prisma.user.findUnique({ where: { email: body.email } });
    if (existing) {
      return jsonOk({ error: "An account with this email already exists." }, 409);
    }

    const user = await prisma.user.create({
      data: {
        name: body.name,
        email: body.email,
        passwordHash: hashPassword(body.password),
        currency: "INR",
      },
    });

    await bootstrapNewUser(prisma, user.id);
    await createSession(user.id);

    return jsonOk(
      {
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          currency: user.currency,
        },
      },
      201
    );
  } catch (err) {
    return handleApiError(err);
  }
}
