'use strict';
/** What kind of document a source is: html | pdf | image | rss. Looks at content-type, magic bytes, then the URL. */
const IMAGE_EXT = /\.(png|jpe?g|gif|webp|tiff?|bmp)(\?|#|$)/i;

function detectKind({ url = '', contentType = '', head = null } = {}) {
  const ct = String(contentType).toLowerCase();
  if (head && head.length >= 4 && head.slice(0, 4).toString('latin1') === '%PDF') return 'pdf';
  if (head && head.length >= 4) {
    const h = head.slice(0, 4);
    if (h[0] === 0x89 && h[1] === 0x50) return 'image';          // PNG
    if (h[0] === 0xff && h[1] === 0xd8) return 'image';          // JPEG
    if (h.slice(0, 3).toString('latin1') === 'GIF') return 'image';
  }
  if (ct.includes('application/pdf')) return 'pdf';
  if (ct.startsWith('image/')) return 'image';
  if (ct.includes('rss') || ct.includes('atom')) return 'rss';
  if (/\.pdf(\?|#|$)/i.test(url)) return 'pdf';
  if (IMAGE_EXT.test(url)) return 'image';
  if (/(rss|feed)[^/]*\.xml(\?|#|$)/i.test(url) || /\.xml(\?|#|$)/i.test(url)) return 'rss';
  return 'html';
}

module.exports = { detectKind };
