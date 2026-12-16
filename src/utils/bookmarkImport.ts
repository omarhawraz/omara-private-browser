import type { BookmarkItem } from '../types/browser';

/**
 * Parses standard Netscape HTML bookmark exports produced by Chrome, Edge,
 * Brave, Firefox, Safari, and Opera into Omara BookmarkItems.
 */
export function parseBookmarksHtml(html: string): BookmarkItem[] {
  const results: BookmarkItem[] = [];
  const seenUrls = new Set<string>();

  if (typeof DOMParser !== 'undefined') {
    try {
      const doc = new DOMParser().parseFromString(html, 'text/html');
      const anchors = Array.from(doc.querySelectorAll('a[href]'));
      anchors.forEach((a, idx) => {
        const href = (a.getAttribute('href') || '').trim();
        if (!/^https?:\/\//i.test(href) || seenUrls.has(href)) return;
        seenUrls.add(href);
        const title = (a.textContent || '').trim() || href.replace(/^https?:\/\//i, '').split('/')[0];
        results.push({
          id: `imp-${Date.now()}-${idx}`,
          title: title.slice(0, 60),
          url: href,
        });
      });
      if (results.length > 0) return results;
    } catch {
      // Fallback to regex parser below
    }
  }

  const linkRe = /<a\b[^>]*href=["'](https?:\/\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let match: RegExpExecArray | null;
  let idx = 0;
  while ((match = linkRe.exec(html)) !== null) {
    const href = match[1].trim();
    if (seenUrls.has(href)) continue;
    seenUrls.add(href);
    const rawLabel = match[2].replace(/<[^>]+>/g, '').trim();
    results.push({
      id: `imp-${Date.now()}-${idx++}`,
      title: (rawLabel || href.replace(/^https?:\/\//i, '').split('/')[0]).slice(0, 60),
      url: href,
    });
  }
  return results;
}
