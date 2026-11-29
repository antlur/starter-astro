import { formatMenuPrice, menuItemPricing, type SiteMenu } from "./backstage/menus";
import { richTextToPlainText } from "./sanitize-rich-text";

export const serializeJsonLd = (value: object): string => JSON.stringify(value).replace(/</g, "\\u003c");

export const menuStructuredData = (menu: SiteMenu, url?: string) => ({
  "@context": "https://schema.org",
  "@type": "Menu",
  "@id": url ? `${url}#menu` : undefined,
  name: menu.title,
  description: menu.subtitle || undefined,
  url,
  hasMenuSection: menu.categories.length ? menu.categories.map((category) => ({
    "@type": "MenuSection",
    name: category.title,
    description: richTextToPlainText(category.description ?? "") || undefined,
    hasMenuItem: category.items.length ? category.items.map((item) => {
      const { single, columns, additional } = menuItemPricing(category, item);
      const offers = (single ? [single] : [...columns, ...additional]).flatMap(({ value, label }) => {
        const display = formatMenuPrice(value);
        const price = /^\$((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?)$/.exec(display)?.[1];
        if (!price) return [];
        return [{
          "@type": "Offer",
          name: label || undefined,
          price: price.replaceAll(",", ""),
          priceCurrency: "USD",
        }];
      });
      return {
        "@type": "MenuItem",
        name: item.title,
        description: richTextToPlainText(item.description ?? "") || undefined,
        image: item.imageUrl || undefined,
        offers: offers.length ? offers : undefined,
      };
    }) : undefined,
  })) : undefined,
});
