interface FooterPromotion {
  heading: string;
  body?: string;
  placement?: "before-location-hours" | "after-location-hours";
  action: { label: string; href: string };
}

export const footerPromotions: readonly FooterPromotion[] = [];
