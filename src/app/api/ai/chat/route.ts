import { NextResponse } from "next/server";
import { db } from "@/db";
import { aiMessages } from "@/db/schema";
import { asc } from "drizzle-orm";
import { ensureSystemDefaults, generateId } from "@/lib/vault";
import { getCorpusStats } from "@/lib/ai/polar-engine";
import { executePolarCommand } from "@/lib/ai/polar-executor";
import { safeJsonParse } from "@/lib/utils";
import type { AiClientAction } from "@/lib/types";

export async function GET() {
  try {
    await ensureSystemDefaults();
    const [rows, stats] = await Promise.all([
      db.select().from(aiMessages).orderBy(asc(aiMessages.createdAt)).limit(200),
      Promise.resolve(getCorpusStats()),
    ]);

    return NextResponse.json({
      stats,
      messages: rows.map((r) => ({
        id: r.id,
        role: r.role as "user" | "assistant",
        content: r.content,
        intent: r.intent ?? null,
        confidence: r.confidence !== null ? Number(r.confidence) : null,
        matchedPattern: r.matchedPattern ?? null,
        typoCorrected: r.typoCorrected ?? null,
        latencyMs: r.latencyMs !== null ? Number(r.latencyMs) : null,
        actions: safeJsonParse<AiClientAction[]>(r.actionsJson, []),
        createdAt: r.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    console.error("GET /api/ai/chat error:", error);
    return NextResponse.json({ error: "Failed to load AI chat" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    await ensureSystemDefaults();
    const body = (await req.json()) as { message?: string; attachedCoverUrl?: string | null };
    const message = (body.message || "").trim();
    if (!message) {
      return NextResponse.json({ error: "Empty message" }, { status: 400 });
    }

    const result = await executePolarCommand(message, body.attachedCoverUrl ?? null);
    const isClear = result.classification.intent === "clear_chat";

    let userMsg = null;
    if (!isClear) {
      const [u] = await db
        .insert(aiMessages)
        .values({
          id: generateId("msg"),
          role: "user",
          content: message,
          createdAt: new Date(Date.now() - 5),
        })
        .returning();
      userMsg = {
        id: u.id,
        role: "user" as const,
        content: u.content,
        intent: null,
        confidence: null,
        matchedPattern: null,
        typoCorrected: null,
        latencyMs: null,
        actions: [],
        createdAt: u.createdAt.toISOString(),
      };
    }

    const [a] = await db
      .insert(aiMessages)
      .values({
        id: generateId("msg"),
        role: "assistant",
        content: result.reply,
        intent: result.classification.intent,
        confidence: result.classification.confidence,
        matchedPattern: result.classification.matchedPattern,
        typoCorrected: result.classification.typoCorrected,
        latencyMs: result.classification.latencyMs,
        actionsJson: JSON.stringify(result.actions),
      })
      .returning();

    return NextResponse.json({
      ok: true,
      userMessage: userMsg,
      assistantMessage: {
        id: a.id,
        role: "assistant" as const,
        content: a.content,
        intent: a.intent,
        confidence: a.confidence !== null ? Number(a.confidence) : null,
        matchedPattern: a.matchedPattern,
        typoCorrected: a.typoCorrected,
        latencyMs: a.latencyMs !== null ? Number(a.latencyMs) : null,
        actions: result.actions,
        createdAt: a.createdAt.toISOString(),
      },
      actions: result.actions,
      matchedFiles: result.matchedFiles ?? [],
      stats: result.classification.corpusStats,
    });
  } catch (error) {
    console.error("POST /api/ai/chat error:", error);
    return NextResponse.json({ error: "AI execution failed" }, { status: 500 });
  }
}

export async function DELETE() {
  await db.delete(aiMessages);
  return NextResponse.json({ ok: true });
}
