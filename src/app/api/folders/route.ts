import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { folders } from "@/db/schema";
import { ensureSystemDefaults, generateId } from "@/lib/vault";
import { sanitizeFileName } from "@/lib/utils";
import { serializeFolder } from "@/lib/media-serializers";

const createSchema = z.object({
  name: z.string().min(1).max(160),
  parentId: z.string().max(100).nullable().optional(),
  description: z.string().max(400).optional(),
  color: z.string().max(32).optional(),
  categoryHint: z.string().max(32).optional(),
  sourceType: z.enum(["vault", "opfs", "local-handle"]).optional(),
});

export async function POST(req: Request) {
  try {
    await ensureSystemDefaults();
    const parsed = createSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid folder name" }, { status: 400 });
    }
    const d = parsed.data;
    const [row] = await db
      .insert(folders)
      .values({
        id: generateId("fld"),
        name: sanitizeFileName(d.name),
        parentId: d.parentId ?? null,
        description: d.description ?? "",
        color: d.color ?? "#38bdf8",
        categoryHint: d.categoryHint ?? "all",
        sourceType: d.sourceType ?? "vault",
        sortOrder: 50,
      })
      .returning();

    return NextResponse.json({ ok: true, folder: serializeFolder(row, []) }, { status: 201 });
  } catch (error) {
    console.error("POST /api/folders error:", error);
    return NextResponse.json({ error: "Failed to create folder" }, { status: 500 });
  }
}
