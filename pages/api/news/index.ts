import { ETemplateError } from '@/enums/template-error-enum';
import { getNews, INewsItem, INewsSourceStatus } from '@/utils/news';
import type { NextApiRequest, NextApiResponse } from 'next';

type INewsAPI = {
  isSuccess: boolean;
  message: string;
  data?: INewsItem[];
  sources?: INewsSourceStatus[];
  fetchedAt?: string;
};

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<INewsAPI>
): Promise<void> {
  if (req.method !== 'GET') {
    return res
      .status(405)
      .json({ isSuccess: false, message: ETemplateError.err405 });
  }

  try {
    const { items, sources, fetchedAt } = await getNews(
      req.query.refresh === '1'
    );
    return res.status(200).json({
      isSuccess: true,
      message: `Found ${items.length} article(s).`,
      data: items,
      sources: sources,
      fetchedAt: new Date(fetchedAt).toISOString()
    });
  } catch (error) {
    return res.status(500).json({
      isSuccess: false,
      message:
        error instanceof Error
          ? error.message.replace(/ \(value\)$/, '')
          : ETemplateError.err500other
    });
  }
}
