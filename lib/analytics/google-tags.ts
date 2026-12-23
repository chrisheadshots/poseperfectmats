/**
 * Google Ads (AW-873332492) & GA4 (dedicated Fail Up / PosePerfect property) tracking.
 *
 * Intentionally does NOT fall back to Chris Headshots GA4 properties (G-01RR2HPQEP or
 * G-BRY80SQ5H0) so Fail Up / PosePerfect traffic never pollutes Chris Headshots GA4.
 * Set NEXT_PUBLIC_GA4_MEASUREMENT_ID in Vercel once the dedicated GA4 stream is created.
 */

export const GOOGLE_ADS_ID =
  process.env.NEXT_PUBLIC_GOOGLE_ADS_ID?.trim() || "AW-873332492";

export const GA4_MEASUREMENT_ID =
  process.env.NEXT_PUBLIC_GA4_MEASUREMENT_ID?.trim() || "";

export const GTM_ID = process.env.NEXT_PUBLIC_GTM_ID?.trim() || "";

export const GOOGLE_TAG_PRIMARY_ID = GA4_MEASUREMENT_ID || GOOGLE_ADS_ID;

export const CROSS_DOMAIN_LINKER_DOMAINS = [
  "poseperfectmats.com",
  "www.poseperfectmats.com",
  "failupinc.com",
  "www.failupinc.com",
  "checkout.failupinc.com",
  "shop.app",
] as const;

/** Matches Fail Up Inc. Shopify Google & YouTube app conversion labels for AW-873332492. */
export const GOOGLE_ADS_CONVERSION_LABELS = {
  view_item: "AW-873332492/mNAYCKn_nuIaEIz-t6AD",
  add_to_cart: "AW-873332492/tsGbCKP_nuIaEIz-t6AD",
} as const;

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
    __ppmGoogleReady?: boolean;
  }
}

export type GoogleEcommerceItem = {
  item_id: string;
  item_name: string;
  item_variant?: string;
  price: number;
  quantity: number;
};

export function trackGoogleEvent(
  eventName: string,
  params?: Record<string, unknown>,
) {
  if (typeof window === "undefined") return;
  if (!GOOGLE_ADS_ID && !GA4_MEASUREMENT_ID) return;

  if (typeof window.gtag === "function") {
    window.gtag("event", eventName, params ?? {});
    return;
  }

  window.dataLayer = window.dataLayer ?? [];
  window.dataLayer.push(["event", eventName, params ?? {}]);
}

export function trackGooglePageView(pagePath: string) {
  if (typeof window === "undefined") return;
  if (!GA4_MEASUREMENT_ID) return;
  trackGoogleEvent("page_view", {
    send_to: GA4_MEASUREMENT_ID,
    page_path: pagePath,
    page_location: window.location?.href,
  });
}

export function trackGoogleViewItem(params: {
  itemId: string;
  itemName: string;
  value: number;
  currency?: string;
}) {
  const currency = params.currency ?? "USD";
  if (GA4_MEASUREMENT_ID) {
    trackGoogleEvent("view_item", {
      send_to: GA4_MEASUREMENT_ID,
      currency,
      value: params.value,
      items: [
        {
          item_id: params.itemId,
          item_name: params.itemName,
          price: params.value,
          quantity: 1,
        },
      ],
    });
  }
  if (GOOGLE_ADS_ID === "AW-873332492") {
    trackGoogleEvent("conversion", {
      send_to: GOOGLE_ADS_CONVERSION_LABELS.view_item,
      value: params.value,
      currency,
      ecomm_prodid: params.itemId,
      ecomm_pagetype: "product",
      ecomm_totalvalue: params.value,
    });
  }
}

export function trackGoogleAddToCart(params: {
  items: GoogleEcommerceItem[];
  value: number;
  currency?: string;
}) {
  const currency = params.currency ?? "USD";
  if (GA4_MEASUREMENT_ID) {
    trackGoogleEvent("add_to_cart", {
      send_to: GA4_MEASUREMENT_ID,
      currency,
      value: params.value,
      items: params.items,
    });
  }
  if (GOOGLE_ADS_ID === "AW-873332492") {
    trackGoogleEvent("conversion", {
      send_to: GOOGLE_ADS_CONVERSION_LABELS.add_to_cart,
      value: params.value,
      currency,
    });
  }
}