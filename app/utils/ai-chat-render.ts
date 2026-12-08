import { remark } from 'remark';
import remarkGfm from 'remark-gfm';
import remarkHtml from 'remark-html';
import sanitizeHtml from 'sanitize-html';
import 'server-only';

// Markdown answer -> safe HTML (links open in a new tab).
export const renderMarkdown = async (markdown: string): Promise<string> => {
  const html = String(await remark().use(remarkGfm).use(remarkHtml, { sanitize: true }).process(markdown));
  return sanitizeHtml(html, {
    allowedTags: sanitizeHtml.defaults.allowedTags.concat(['del', 'input']),
    allowedAttributes: {
      a: ['href', 'title', 'target', 'rel'],
      code: ['class'],
      input: ['type', 'checked', 'disabled'],
      th: ['align'],
      td: ['align']
    },
    allowedSchemes: ['http', 'https', 'mailto'],
    transformTags: {
      a: (tagName, attribs) => ({
        tagName,
        attribs: {
          ...attribs,
          ...(/^https?:/i.test(attribs.href ?? '') && { target: '_blank', rel: 'noopener noreferrer' })
        }
      })
    }
  });
};
