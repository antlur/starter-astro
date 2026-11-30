import sanitizeHtml from "sanitize-html";

const origin = "https://secure.campaigner.com";
const formPath = "/CSB/Public/Form.aspx";
const formIdPattern = /^[1-9][0-9]{0,11}$/;

export const campaignerFormUrl = (value: unknown): string | null => {
  const id = typeof value === "string" ? value.trim() : "";
  return formIdPattern.test(id) ? `${origin}${formPath}?fid=${id}` : null;
};

const legacyIframeAttributes = new Set(["id", "src", "title", "frameborder", "height", "width", "scrolling", "style"]);

export const readLegacyCampaignerSignup = (markup: unknown): { id: string; title: string } | null => {
  if (typeof markup !== "string" || markup.length > 4096) return null;

  let invalid = false;
  let iframe: { src?: string; title?: string } | undefined;

  // Parse the old embed only to extract its provider URL and title. Never render the markup.
  sanitizeHtml(markup, {
    allowedTags: ["iframe"],
    allowedAttributes: {},
    onOpenTag(name, attributes) {
      if (name !== "iframe" || iframe || Object.keys(attributes).some((key) => !legacyIframeAttributes.has(key))) {
        invalid = true;
      } else {
        iframe = { src: attributes.src, title: attributes.title };
      }
    },
    onCloseTag(name, implied) {
      if (name === "iframe" && implied) invalid = true;
    },
    textFilter(text, tag) {
      if (text.trim() && (tag !== "iframe" || text.includes("&lt;"))) invalid = true;
      return "";
    },
  });
  if (invalid || !iframe?.src) return null;

  try {
    const url = new URL(iframe.src);
    const id = url.searchParams.get("fid");
    if (url.origin !== origin || url.pathname !== formPath || url.username || url.password || url.hash
      || url.searchParams.size !== 1 || !id || !formIdPattern.test(id)) return null;
    return { id, title: iframe.title?.trim() ?? "" };
  } catch {
    return null;
  }
};
