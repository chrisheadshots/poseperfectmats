import { NextResponse } from "next/server";
import type { CatalogItemId } from "@/lib/catalog/catalog";
import type { CartAttributeInput } from "@/lib/shopify/cart";
import { addItemsToCart } from "@/lib/shopify/checkout";

function sanitizeAttributes(raw: unknown): CartAttributeInput[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const cleaned: CartAttributeInput[] = [];
  for (const entry of raw.slice(0, 30)) {
    if (
      entry &&
      typeof entry === "object" &&
      "key" in entry &&
      "value" in entry &&
      typeof entry.key === "string" &&
      typeof entry.value === "string"
    ) {
      const key = entry.key.trim().slice(0, 128);
      const value = entry.value.trim().slice(0, 512);
      if (key && value) cleaned.push({ key, value });
    }
  }
  return cleaned.length ? cleaned : undefined;
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      lines?: Array<{ itemId: CatalogItemId; quantity: number }>;
      itemId?: CatalogItemId;
      quantity?: number;
      attributes?: unknown;
    };

    const lines =
      body.lines ??
      (body.itemId
        ? [{ itemId: body.itemId, quantity: Math.max(1, body.quantity ?? 1) }]
        : []);

    const result = await addItemsToCart(
      lines,
      sanitizeAttributes(body.attributes),
    );
    if (!result.ok) {
      return NextResponse.json(result, { status: 400 });
    }
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}