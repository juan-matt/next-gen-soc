'use client';

import { T } from '@/i18n';
import CustomButton from '@/components/custom/CustomButton';
import useNews, { INewsItem, INewsSourceStatus } from '@/hooks/useNews';
import { convertDateTime } from '@/utils/datetime';
import {
  NavigateNext as NavigateNextIcon,
  OpenInNew as OpenInNewIcon,
  Refresh as RefreshIcon,
  Search as SearchIcon
} from '@mui/icons-material';
import {
  Box,
  Breadcrumbs,
  Card,
  CardActionArea,
  CardContent,
  Chip,
  InputAdornment,
  Skeleton,
  TextField,
  Tooltip
} from '@mui/material';
import { ReactElement, useMemo, useState } from 'react';

const PAGE_SIZE = 24;

function NewsCard({ item }: { item: INewsItem }): ReactElement {
  const [isImageBroken, setIsImageBroken] = useState<boolean>(false);
  const published = item.publishedAt ? convertDateTime(item.publishedAt) : null;

  return (
    <Card variant="outlined" className="flex h-full flex-col">
      <CardActionArea
        component="a"
        href={item.link}
        target="_blank"
        rel="noopener noreferrer"
        className="flex h-full flex-col items-stretch justify-start"
      >
        {item.image && !isImageBroken && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={item.image}
            alt=""
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={(): void => setIsImageBroken(true)}
            className="h-40 w-full object-cover"
          />
        )}
        <CardContent className="flex flex-1 flex-col gap-2">
          <Box className="flex items-center justify-between gap-2">
            <Chip label={item.source} size="small" color="secondary" />
            {published && (
              <Tooltip title={published[0]}>
                <Box className="text-xs whitespace-nowrap text-gray-500">
                  {published[1]}
                </Box>
              </Tooltip>
            )}
          </Box>
          <Box className="text-base leading-snug font-semibold">
            {item.title}
          </Box>
          {item.summary && (
            <Box className="line-clamp-4 text-sm text-gray-600">
              {item.summary}
            </Box>
          )}
          <Box className="mt-auto flex items-center justify-between gap-2 pt-1">
            <Box className="flex flex-wrap gap-1">
              {item.categories.slice(0, 3).map(
                (category: string): ReactElement => (
                  <Chip
                    key={category}
                    label={category}
                    size="small"
                    variant="outlined"
                  />
                )
              )}
            </Box>
            <OpenInNewIcon fontSize="small" className="text-gray-400" />
          </Box>
        </CardContent>
      </CardActionArea>
    </Card>
  );
}

export default function CyberSecurityNewsPage(): ReactElement {
  const { news, sources, fetchedAt, isLoading, isValidating, handleRefresh } =
    useNews();

  const [selectedSource, setSelectedSource] = useState<string>('all');
  const [search, setSearch] = useState<string>('');
  const [visibleCount, setVisibleCount] = useState<number>(PAGE_SIZE);

  const filteredNews = useMemo((): INewsItem[] => {
    const keyword = search.trim().toLowerCase();
    return news.filter(
      (item: INewsItem): boolean =>
        (selectedSource === 'all' || item.sourceId === selectedSource) &&
        (!keyword ||
          item.title.toLowerCase().includes(keyword) ||
          item.summary.toLowerCase().includes(keyword) ||
          item.categories.some((category: string): boolean =>
            category.toLowerCase().includes(keyword)
          ))
    );
  }, [news, selectedSource, search]);

  const handleSelectSource = (id: string): void => {
    setSelectedSource(id);
    setVisibleCount(PAGE_SIZE);
  };

  return (
    <Box className="space-y-3">
      <Breadcrumbs
        separator={<NavigateNextIcon fontSize="small" />}
        className="items-center pb-2 select-none"
      >
        <Box className="text-sm">AgenticSOC</Box>
        <Box className="text-sm"><T>Other</T></Box>
        <Box className="text-sm font-bold"><T>Cyber Security News</T></Box>
      </Breadcrumbs>

      <Box className="flex flex-wrap items-center gap-3">
        <TextField
          size="small"
          placeholder="Search title, summary or tag"
          value={search}
          onChange={(event): void => {
            setSearch(event.target.value);
            setVisibleCount(PAGE_SIZE);
          }}
          className="min-w-[260px] flex-1"
          slotProps={{
            input: {
              startAdornment: (
                <InputAdornment position="start">
                  <SearchIcon fontSize="small" />
                </InputAdornment>
              )
            }
          }}
        />
        <Box className="flex items-center gap-3">
          {fetchedAt && (
            <Tooltip title={convertDateTime(fetchedAt)[0]}>
              <Box className="text-xs whitespace-nowrap text-gray-500">
                Updated {convertDateTime(fetchedAt)[1]}
              </Box>
            </Tooltip>
          )}
          <CustomButton
            label="Refresh"
            fullWidth={false}
            variant="outlined"
            startIcon={<RefreshIcon />}
            isLoading={isValidating}
            handleAction={handleRefresh}
          />
        </Box>
      </Box>

      <Box className="flex flex-wrap gap-2">
        <Chip
          label={`All (${news.length})`}
          color={selectedSource === 'all' ? 'secondary' : 'default'}
          variant={selectedSource === 'all' ? 'filled' : 'outlined'}
          onClick={(): void => handleSelectSource('all')}
        />
        {sources.map(
          (source: INewsSourceStatus): ReactElement => (
            <Tooltip
              key={source.id}
              title={
                source.isSuccess
                  ? ''
                  : `Failed to load: ${source.error ?? 'unknown error'}`
              }
            >
              <Chip
                label={`${source.name} (${source.count})`}
                color={
                  !source.isSuccess
                    ? 'error'
                    : selectedSource === source.id
                      ? 'secondary'
                      : 'default'
                }
                variant={selectedSource === source.id ? 'filled' : 'outlined'}
                onClick={(): void => handleSelectSource(source.id)}
              />
            </Tooltip>
          )
        )}
      </Box>

      {isLoading ? (
        <Box className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }, (_, index) => (
            <Skeleton key={index} variant="rounded" height={260} />
          ))}
        </Box>
      ) : filteredNews.length === 0 ? (
        <Box className="py-16 text-center text-sm text-gray-500">
          No articles found.
        </Box>
      ) : (
        <>
          <Box className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {filteredNews.slice(0, visibleCount).map(
              (item: INewsItem): ReactElement => (
                <NewsCard key={item.id} item={item} />
              )
            )}
          </Box>
          {visibleCount < filteredNews.length && (
            <Box className="flex justify-center pt-2">
              <CustomButton
                label={`Load more (${filteredNews.length - visibleCount} left)`}
                fullWidth={false}
                variant="outlined"
                handleAction={(): void =>
                  setVisibleCount((count: number): number => count + PAGE_SIZE)
                }
              />
            </Box>
          )}
        </>
      )}
    </Box>
  );
}
