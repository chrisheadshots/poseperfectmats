"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import Script from "next/script";
import { captureAttributionFromWindow } from "@/lib/analytics/attribution";
import {
  CROSS_DOMAIN_LINKER_DOMAINS,
  GA4_MEASUREMENT_ID,
  GOOGLE_ADS_ID,
  GOOGLE_TAG_PRIMARY_ID,
  GTM_ID,
  trackGooglePageView,
} from "@/lib/analytics/google-tags";

export function GoogleTags() {
  const pathname = usePathname();
  const initialMount = useRef(true);

  useEffect(() => {
    captureAttributionFromWindow();
    if (initialMount.current) {
      initialMount.current = false;
      return;
    }
    trackGooglePageView(pathname);
  }, [pathname]);

  const configCommands = [
    `gtag('set', 'linker', ${JSON.stringify({
      domains: CROSS_DOMAIN_LINKER_DOMAINS,
      accept_incoming: true,
    })});`,
    GOOGLE_ADS_ID ? `gtag('config', '${GOOGLE_ADS_ID}');` : "",
    GA4_MEASUREMENT_ID ? `gtag('config', '${GA4_MEASUREMENT_ID}');` : "",
  ]
    .filter(Boolean)
    .join("\n  ");

  return (
    <>
      {GTM_ID ? (
        <Script id="google-tag-manager" strategy="afterInteractive">
          {`
(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':
new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],
j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src=
'https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);
})(window,document,'script','dataLayer','${GTM_ID}');
          `}
        </Script>
      ) : null}

      {GOOGLE_TAG_PRIMARY_ID ? (
        <>
          <Script
            id="google-gtag-src"
            src={`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(GOOGLE_TAG_PRIMARY_ID)}`}
            strategy="afterInteractive"
          />
          <Script id="google-gtag-init" strategy="afterInteractive">
            {`
window.dataLayer = window.dataLayer || [];
window.gtag = window.gtag || function(){window.dataLayer.push(arguments);};
if (!window.__ppmGoogleReady) {
  window.__ppmGoogleReady = true;
  window.gtag('js', new Date());
  ${configCommands}
}
            `}
          </Script>
        </>
      ) : null}
    </>
  );
}