/// <reference types="astro/client" />

interface ImportMetaEnv {
  readonly BACKSTAGE_SOURCE?: "api" | "fixture";
  readonly BACKSTAGE_FORM_SUBMISSIONS_ENABLED?: string;
  readonly BACKSTAGE_API_URL?: string;
  readonly BACKSTAGE_API_KEY?: string;
  readonly BACKSTAGE_ACCOUNT_ID?: string;
  readonly BACKSTAGE_NAVIGATION_ID?: string;
  readonly SITE_URL?: string;
  readonly SITE_INDEXABLE?: string;
  readonly GOOGLE_ANALYTICS_ID?: string;
  readonly SITE_DEMO_REVIEWS?: string;
  readonly SITE_HEADER_LOGO_SIZE?: string;
  readonly SITE_MOBILE_ACTION_LAYOUT?: string;
  readonly SITE_FOOTER_LOGO_TREATMENT?: string;
  readonly SITE_SINGLE_MENU_ROUTE?: string;
  readonly SITE_LOCATION_CARD_DESCRIPTIONS?: string;
  readonly SITE_LOCATION_ORDER?: string;
  readonly SITE_LOCATION_CARD_SERVICES?: string;
  readonly SITE_LOCATION_FOOTER_LAYOUT?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
