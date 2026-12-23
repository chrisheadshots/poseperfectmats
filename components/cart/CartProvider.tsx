"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  captureAttributionFromWindow,
  decorateCheckoutUrl,
  getCrossDomainGlParam,
  toShopifyCartAttributes,
} from "@/lib/analytics/attribution";
import { trackGoogleAddToCart } from "@/lib/analytics/google-tags";
import { trackMetaEvent } from "@/lib/analytics/meta-pixel";
import {
  CATALOG,
  googleProductId,
  type CatalogItemId,
} from "@/lib/catalog/catalog";
import type { ShopifyCart } from "@/lib/shopify/cart";
import type { CartApiResponse, CartGetResponse } from "./cart-types";

type AddPayload =
  | { itemId: CatalogItemId; quantity?: number }
  | { lines: Array<{ itemId: CatalogItemId; quantity: number }> };

type CartContextValue = {
  cart: ShopifyCart | null;
  configured: boolean;
  loading: boolean;
  pending: boolean;
  error: string | null;
  open: boolean;
  totalQuantity: number;
  refresh: () => Promise<void>;
  openCart: () => void;
  closeCart: () => void;
  toggleCart: () => void;
  addItem: (payload: AddPayload) => Promise<boolean>;
  setLineQuantity: (lineId: string, quantity: number) => Promise<void>;
  removeLine: (lineId: string) => Promise<void>;
  checkout: () => Promise<void>;
};

const CartContext = createContext<CartContextValue | null>(null);

async function readJson<T>(res: Response): Promise<T> {
  return (await res.json()) as T;
}

export function CartProvider({ children }: { children: ReactNode }) {
  const addInFlight = useRef(false);
  const [cart, setCart] = useState<ShopifyCart | null>(null);
  const [configured, setConfigured] = useState(true);
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/cart", { cache: "no-store" });
      const data = await readJson<CartGetResponse>(res);
      if (!data.ok) {
        setError(data.error);
        return;
      }
      setConfigured(data.configured);
      setCart(data.cart);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load cart");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    captureAttributionFromWindow();
    void refresh();
  }, [refresh]);

  const openCart = useCallback(() => setOpen(true), []);
  const closeCart = useCallback(() => setOpen(false), []);
  const toggleCart = useCallback(() => setOpen((v) => !v), []);

  const addItem = useCallback(
    async (payload: AddPayload) => {
      if (addInFlight.current) return false;
      addInFlight.current = true;
      setPending(true);
      setError(null);
      try {
        const attribution = captureAttributionFromWindow();
        const attributes = toShopifyCartAttributes(attribution);
        const body =
          "lines" in payload
            ? {
                lines: payload.lines,
                ...(attributes.length ? { attributes } : {}),
              }
            : {
                itemId: payload.itemId,
                quantity: Math.max(1, payload.quantity ?? 1),
                ...(attributes.length ? { attributes } : {}),
              };

        const res = await fetch("/api/cart/add", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        const data = await readJson<CartApiResponse>(res);
        if (!data.ok) {
          setError(data.error);
          return false;
        }

        if (data.mode === "fallback") {
          const gl = getCrossDomainGlParam();
          window.location.href = decorateCheckoutUrl(data.checkoutUrl, {
            attribution,
            gl,
          });
          return true;
        }

        const updatedCart = data.cart;
        setCart(updatedCart);
        setOpen(true);

        const lines =
          "lines" in payload
            ? payload.lines
            : [
                {
                  itemId: payload.itemId,
                  quantity: Math.max(1, payload.quantity ?? 1),
                },
              ];
        const value = lines.reduce((sum, line) => {
          const item = CATALOG[line.itemId];
          return sum + (item.priceCents / 100) * line.quantity;
        }, 0);
        trackMetaEvent("AddToCart", {
          content_ids: lines.map((line) => {
            const item = CATALOG[line.itemId];
            const addedLine = updatedCart?.lines.nodes.find(
              (entry) => entry.merchandise.product.handle === item.handle,
            );
            return addedLine?.merchandise.id.split("/").pop() ?? item.metaContentId;
          }),
          content_type: "product",
          value,
          currency: "USD",
          num_items: lines.reduce((sum, line) => sum + line.quantity, 0),
        });
        trackGoogleAddToCart({
          value,
          items: lines.map((line) => {
            const item = CATALOG[line.itemId];
            return {
              item_id: googleProductId(item),
              item_name: item.title,
              item_variant: item.shortTitle,
              price: item.priceCents / 100,
              quantity: line.quantity,
            };
          }),
        });
        return true;
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not add to cart");
        return false;
      } finally {
        addInFlight.current = false;
        setPending(false);
      }
    },
    [],
  );

  const setLineQuantity = useCallback(async (lineId: string, quantity: number) => {
    setPending(true);
    setError(null);
    try {
      const res = await fetch("/api/cart/update", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lineId, quantity }),
      });
      const data = await readJson<CartApiResponse>(res);
      if (!data.ok) {
        setError(data.error);
        return;
      }
      if (data.mode === "cart") setCart(data.cart);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update cart");
    } finally {
      setPending(false);
    }
  }, []);

  const removeLine = useCallback(
    async (lineId: string) => {
      await setLineQuantity(lineId, 0);
    },
    [setLineQuantity],
  );

  const checkout = useCallback(async () => {
    setPending(true);
    setError(null);
    try {
      const attribution = captureAttributionFromWindow();
      const gl = getCrossDomainGlParam();
      const attributes = toShopifyCartAttributes(attribution);
      const res = await fetch("/api/cart/checkout", {
        method: "POST",
        ...(attributes.length
          ? {
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ attributes }),
            }
          : {}),
      });
      const data = await readJson<CartApiResponse>(res);
      if (!data.ok) {
        setError(data.error);
        return;
      }

      // Shopify's native Meta & Google integrations own InitiateCheckout / begin_checkout
      // at checkout load. Sending them here too would double-count the same checkout.
      window.location.href = decorateCheckoutUrl(data.checkoutUrl, {
        attribution,
        gl,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Checkout failed");
    } finally {
      setPending(false);
    }
  }, []);

  const value = useMemo<CartContextValue>(
    () => ({
      cart,
      configured,
      loading,
      pending,
      error,
      open,
      totalQuantity: cart?.totalQuantity ?? 0,
      refresh,
      openCart,
      closeCart,
      toggleCart,
      addItem,
      setLineQuantity,
      removeLine,
      checkout,
    }),
    [
      cart,
      configured,
      loading,
      pending,
      error,
      open,
      refresh,
      openCart,
      closeCart,
      toggleCart,
      addItem,
      setLineQuantity,
      removeLine,
      checkout,
    ],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) {
    throw new Error("useCart must be used within CartProvider");
  }
  return ctx;
}