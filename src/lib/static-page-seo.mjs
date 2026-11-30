import { decodeHTMLAttribute } from "entities";

export const staticRedirectPattern = /<meta\s+http-equiv="refresh"\s+content="\d+;url=([^"]+)"/i;

/** @param {string} html */
export function readStaticCanonical(html) {
  const tag = html.match(/<link\b[^>]*\brel=["']canonical["'][^>]*>/i)?.[0];
  const href = tag?.match(/\bhref=["']([^"']+)["']/i)?.[1];
  return href ? decodeHTMLAttribute(href) : undefined;
}

/** @param {string} html */
export function readStaticRobots(html) {
  const tag = html.match(/<meta\b[^>]*\bname=["']robots["'][^>]*>/i)?.[0];
  return tag?.match(/\bcontent=["']([^"']*)["']/i)?.[1];
}
