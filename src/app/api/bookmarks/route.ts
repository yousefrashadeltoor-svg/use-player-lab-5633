import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { bookmarks } from "@/db/schema";
import { eq } from "drizzle-orm";
import { generateId } from "@/lib/vault";

const createSchema = z.object({
  mediaFileId: z.string().min(1).max(100),
  label: z.string().min(1).max(200),
  timestampSec: z.number().nonnegative().optional(),
  endTimestampSec: z.number().nonnegative().nullable().optional(),
  pageNumber: z.number().int().positive().nullable().optional(),
  note: z.string().max(1000).optional(),
});

export async function POST(req: Request) {
  try {
    const parsed = createSchema.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: "Invalid bookmark" }, { status: 400 });
    const d = parsed.data;
    const [row] = await db
      .insert(bookmarks)
      .values({
        id: generateId("bmk"),
        mediaFileId: d.mediaFileId,
        label: d.label.trim(),
        timestampSec: d.timestampSec ?? 0,
        endTimestampSec: d.endTimestampSec ?? null,
        pageNumber: d.pageNumber ?? null,
        note: d.note ?? "",
      })
      .returning();
    return NextResponse.json({ ok: true, bookmark: row }, { status: 201 });
  } catch (error) {
    console.error("POST /api/bookmarks error:", error);
    return NextResponse.json({ error: "Failed to save bookmark" }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const url = new URL(req.url);
    const id = url.searchParams.get("id");
    if (!id) return NextResponse.json({ error: "Missing id" }, { status: 400 });
    await db.delete(bookmarks).where(eq(bookmarks.id, id));
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("DELETE /api/bookmarks error:", error);
    return NextResponse.json({ error: "Failed to delete bookmark" }, { status: 500 });
  }
}
