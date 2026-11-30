interface FooterBrandLink {
  href: string;
  label: string;
  logo: { url: string; width: number; height: number };
  tone?: "original" | "dark" | "light";
}

export const footerBrandLinks: { heading: string; items: readonly FooterBrandLink[] } = {
  heading: "Visit our sister locations",
  items: [],
};

export const footerPartnerBadges: readonly FooterBrandLink[] = [];
