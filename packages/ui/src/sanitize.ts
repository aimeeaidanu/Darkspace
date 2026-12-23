import DOMPurify from 'dompurify';
import { safeUrl } from './links.ts';

const TAGS = [
  'a', 'b', 'blockquote', 'br', 'caption', 'code', 'dd', 'div', 'dl', 'dt', 'em', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'hr', 'i', 'img', 'li', 'ol', 'p', 'pre', 's', 'span', 'strong', 'sub', 'sup', 'table', 'tbody', 'td', 'tfoot', 'th',
  'thead', 'tr', 'u', 'ul',
];

/**
 * Turns instructor-written HTML into a safe fragment: formatting and http(s) links
 * only. No styles, scripts, forms, frames or images, so nothing in it can run code
 * or contact another server. Images become a text placeholder.
 */
export function sanitize(html: string): DocumentFragment {
  const fragment = DOMPurify.sanitize(html, {
    ALLOWED_TAGS: TAGS,
    // No `src`: images are replaced below and must never load.
    ALLOWED_ATTR: ['href', 'alt', 'colspan', 'rowspan', 'start'],
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
    RETURN_DOM_FRAGMENT: true,
  }) as DocumentFragment | null;
  if (!fragment) return document.createDocumentFragment();

  for (const image of fragment.querySelectorAll('img')) {
    const alt = image.getAttribute('alt')?.trim();
    image.replaceWith(alt ? `[Image: ${alt}]` : '[Image]');
  }

  for (const link of fragment.querySelectorAll('a')) {
    const url = safeUrl(link.getAttribute('href'));
    if (url) {
      link.setAttribute('href', url);
      link.setAttribute('target', '_blank');
      link.setAttribute('rel', 'noopener noreferrer');
    } else {
      link.removeAttribute('href');
    }
  }
  return fragment;
}
