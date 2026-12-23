import { NextResponse } from "next/server";
import type { CartAttributeInput } from "@/lib/shopify/cart";
import { getCheckoutUrlFromCart } from "@/lib/shopify/checkout";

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
    let attributes: CartAttributeInput[] | undefined;
    try {
      const body = (await request.json()) as { attributes?: unknown };
      attributes = sanitizeAttributes(body?.attributes);
    } catch {
      // Allow empty POST body for backwards compatibility.
    }

    const result = await getCheckoutUrlFromCart(attributes);
    if (!result.ok) {
      return NextResponse.json(result, { status: 400 });
    }
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}