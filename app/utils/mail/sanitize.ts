import sanitizeHtml from 'sanitize-html';
import 'server-only';

const ALLOWED_TAGS: string[] = [
  'p',
  'br',
  'div',
  'span',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'a',
  'ul',
  'ol',
  'li',
  'blockquote',
  'pre',
  'code',
  'hr',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'img',
  'table',
  'thead',
  'tbody',
  'tfoot',
  'tr',
  'th',
  'td'
];

const COLOR_PATTERN =
  /^(#(?:[0-9a-f]{3}|[0-9a-f]{6})|rgba?\([^)]*\)|[a-z-]+)$/i;
const LENGTH_PATTERN = /^-?\d+(?:\.\d+)?(?:px|pt|em|rem|%)?$/i;
const KEYWORD_PATTERN = /^[a-z-]+$/i;
const FONT_FAMILY_PATTERN = /^[\w\s,'"-]+$/;
const SPACING_PATTERN = /^[-\d.a-z%\s]+$/i;

const ALLOWED_STYLES: Record<string, RegExp[]> = {
  color: [COLOR_PATTERN],
  'background-color': [COLOR_PATTERN],
  'font-family': [FONT_FAMILY_PATTERN],
  'font-size': [LENGTH_PATTERN],
  'font-weight': [KEYWORD_PATTERN, /^\d{3}$/],
  'font-style': [KEYWORD_PATTERN],
  'text-align': [KEYWORD_PATTERN],
  'text-decoration': [/^[a-z\s-]+$/i],
  'line-height': [LENGTH_PATTERN],
  margin: [SPACING_PATTERN],
  padding: [SPACING_PATTERN],
  border: [/^[\w\s#(),.%-]+$/],
  'border-collapse': [KEYWORD_PATTERN],
  width: [LENGTH_PATTERN],
  height: [LENGTH_PATTERN]
};

export const sanitizeBroadcastBody = (html: string): string =>
  sanitizeHtml(html, {
    allowedTags: ALLOWED_TAGS,
    allowedAttributes: {
      '*': ['style', 'align'],
      a: ['href', 'target', 'rel', 'style'],
      img: ['src', 'alt', 'width', 'height', 'style'],
      table: ['border', 'cellpadding', 'cellspacing', 'width', 'style'],
      td: ['colspan', 'rowspan', 'valign', 'width', 'style'],
      th: ['colspan', 'rowspan', 'valign', 'width', 'style']
    },
    allowedStyles: { '*': ALLOWED_STYLES },
    allowedSchemes: ['http', 'https', 'mailto', 'cid'],
    transformTags: {
      a: sanitizeHtml.simpleTransform('a', {
        target: '_blank',
        rel: 'noopener noreferrer'
      })
    }
  });

export const isBroadcastBodyEmpty = (html: string): boolean =>
  sanitizeHtml(html, { allowedTags: [], allowedAttributes: {} })
    .replace(/&nbsp;/g, ' ')
    .trim().length === 0;
