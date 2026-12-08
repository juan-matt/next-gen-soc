'use client';

import { useI18n } from '@/i18n';
import { GETTING_STARTED, GUIDE, IGuideItem, IGuideText } from '@/utils/guidance-content';
import {
  NavigateNext as NavigateNextIcon,
  OpenInNew as OpenIcon,
  Search as SearchIcon,
  TipsAndUpdates as TipIcon
} from '@mui/icons-material';
import { Box, Breadcrumbs, Button, InputAdornment, TextField } from '@mui/material';
import Link from 'next/link';
import { Fragment, ReactElement, ReactNode, useMemo, useState } from 'react';

const ACCENT = '#14b8a6';

// **bold** only.
function Rich(props: { text: string }): ReactElement {
  const parts = props.text.split(/(\*\*[^*]+\*\*)/g);
  return (
    <>
      {parts.map((part, index) =>
        part.startsWith('**') && part.endsWith('**') ? <strong key={index}>{part.slice(2, -2)}</strong> : <Fragment key={index}>{part}</Fragment>
      )}
    </>
  );
}

function ItemCard(props: { item: IGuideItem; pick: (text: IGuideText) => string; openLabel: string; tipsLabel: string; stepsLabel: string }): ReactElement {
  const { item, pick } = props;
  return (
    <Box
      id={`guide-${item.key}`}
      className="scroll-mt-24 rounded-2xl p-4"
      sx={{ bgcolor: 'background.paper', border: 1, borderColor: 'divider', boxShadow: '0 1px 2px rgba(15,23,42,0.05)' }}
    >
      <Box className="flex flex-wrap items-start justify-between gap-2">
        <Box className="text-lg font-bold">{pick(item.title)}</Box>
        {item.path ? (
          <Button component={Link} href={item.path} size="small" color="secondary" endIcon={<OpenIcon sx={{ fontSize: 14 }} />}>
            {props.openLabel}
          </Button>
        ) : null}
      </Box>
      <Box className="mt-1 text-sm" sx={{ color: 'text.secondary' }}>
        <Rich text={pick(item.purpose)} />
      </Box>
      <Box className="mt-3 text-xs font-bold tracking-wider uppercase" sx={{ color: 'text.secondary' }}>
        {props.stepsLabel}
      </Box>
      <Box component="ol" className="mt-1 space-y-1.5">
        {item.steps.map((step, index) => (
          <Box component="li" key={index} className="flex gap-2 text-sm">
            <Box
              className="mt-0.5 flex h-5 w-5 flex-none items-center justify-center rounded-full text-[11px] font-bold text-white"
              sx={{ bgcolor: ACCENT }}
            >
              {index + 1}
            </Box>
            <Box>
              <Rich text={pick(step)} />
            </Box>
          </Box>
        ))}
      </Box>
      {item.tips?.length ? (
        <Box className="mt-3 space-y-1 rounded-xl p-3 text-sm" sx={{ bgcolor: 'rgba(20,184,166,0.08)' }}>
          <Box className="flex items-center gap-1 text-xs font-bold tracking-wider uppercase" sx={{ color: ACCENT }}>
            <TipIcon sx={{ fontSize: 16 }} />
            {props.tipsLabel}
          </Box>
          {item.tips.map((tip, index) => (
            <Box key={index}>
              <Rich text={pick(tip)} />
            </Box>
          ))}
        </Box>
      ) : null}
    </Box>
  );
}

export default function GuidancePage(): ReactElement {
  const { t, lang } = useI18n();
  const pick = (text: IGuideText): string => (lang === 'id' ? text.id : text.en);
  const [search, setSearch] = useState('');

  const groups = useMemo(() => {
    const needle = search.trim().toLowerCase();
    if (!needle) return GUIDE;
    const hay = (item: IGuideItem): string =>
      [item.title, item.purpose, ...item.steps, ...(item.tips ?? [])].map((x) => `${x.en} ${x.id}`).join(' ').toLowerCase() + (item.path ?? '');
    return GUIDE.map((group) => ({ ...group, items: group.items.filter((item) => hay(item).includes(needle)) })).filter((group) => group.items.length);
  }, [search]);

  const section = (title: string, children: ReactNode, id?: string): ReactElement => (
    <Box id={id} className="scroll-mt-24">
      <Box className="mb-2 flex items-center gap-2">
        <Box className="h-5 w-1 rounded-full" sx={{ bgcolor: ACCENT }} />
        <Box className="text-xl font-bold">{title}</Box>
      </Box>
      {children}
    </Box>
  );

  return (
    <Box className="space-y-4">
      <Breadcrumbs separator={<NavigateNextIcon fontSize="small" />} className="items-center pb-2 select-none">
        <Box className="text-sm">AgenticSOC</Box>
        <Box className="text-sm font-bold">{t('Guidance')}</Box>
      </Breadcrumbs>

      <Box
        className="rounded-3xl p-6"
        sx={{
          color: '#fff',
          background: 'radial-gradient(circle at 100% 0%, rgba(20,184,166,0.35), transparent 45%), linear-gradient(135deg, #0b1220 0%, #13203a 60%, #0f2e36 100%)'
        }}
      >
        <Box className="text-2xl font-black">{t('Guidance')}</Box>
        <Box className="mt-1 max-w-3xl text-sm" sx={{ color: 'rgba(255,255,255,0.75)' }}>
          {lang === 'id'
            ? 'Cara memakai setiap menu AgenticSOC: fungsinya, langkah pemakaian, dan tips. Menu yang tidak bisa Anda buka tetap dijelaskan di sini, tetapi tombol "Buka" butuh izin yang sesuai.'
            : 'How to use each AgenticSOC menu: what it is for, the steps and tips. Menus you cannot open are still described here, but "Open" needs the matching permission.'}
        </Box>
        <TextField
          size="small"
          value={search}
          onChange={(e): void => setSearch(e.target.value)}
          placeholder={lang === 'id' ? 'Cari panduan, misalnya "playbook" atau "SLA"' : 'Search the guide, for example "playbook" or "SLA"'}
          className="mt-4 w-full max-w-xl"
          sx={{ '& .MuiInputBase-root': { bgcolor: 'rgba(255,255,255,0.95)', borderRadius: 3 } }}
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
      </Box>

      <Box className="grid gap-4" sx={{ gridTemplateColumns: { xs: '1fr', lg: '220px 1fr' } }}>
        <Box className="hidden lg:block">
          <Box className="sticky top-20 space-y-3 text-sm">
            {!search ? (
              <a href="#guide-start" className="block font-semibold hover:underline">
                {lang === 'id' ? 'Mulai di sini' : 'Getting started'}
              </a>
            ) : null}
            {groups.map((group) => (
              <Box key={group.key}>
                <Box className="text-xs font-bold tracking-wider uppercase" sx={{ color: 'text.secondary' }}>
                  {pick(group.title)}
                </Box>
                {group.items.map((item) => (
                  <a key={item.key} href={`#guide-${item.key}`} className="mt-1 block pl-2 hover:underline">
                    {pick(item.title)}
                  </a>
                ))}
              </Box>
            ))}
          </Box>
        </Box>

        <Box className="min-w-0 space-y-6">
          {!search
            ? section(
                lang === 'id' ? 'Mulai di sini: urutan setup' : 'Getting started: setup order',
                <Box className="grid gap-2" sx={{ gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))' }}>
                  {GETTING_STARTED.map((step, index) => (
                    <Link key={index} href={step.path} className="block">
                      <Box
                        className="h-full rounded-2xl p-3 transition-colors"
                        sx={{ border: 1, borderColor: 'divider', bgcolor: 'background.paper', '&:hover': { borderColor: ACCENT } }}
                      >
                        <Box className="flex items-center gap-2">
                          <Box className="text-2xl font-black" sx={{ color: ACCENT }}>
                            {String(index + 1).padStart(2, '0')}
                          </Box>
                          <Box className="font-bold">{pick(step.title)}</Box>
                        </Box>
                        <Box className="mt-1 text-sm" sx={{ color: 'text.secondary' }}>
                          {pick(step.text)}
                        </Box>
                      </Box>
                    </Link>
                  ))}
                </Box>,
                'guide-start'
              )
            : null}

          {groups.map((group) => (
            <Fragment key={group.key}>
              {section(
              pick(group.title),
              <Box className="grid gap-3" sx={{ gridTemplateColumns: { xs: '1fr', xl: 'repeat(2, 1fr)' } }}>
                {group.items.map((item) => (
                  <ItemCard
                    key={item.key}
                    item={item}
                    pick={pick}
                    openLabel={lang === 'id' ? 'Buka' : 'Open'}
                    stepsLabel={lang === 'id' ? 'Cara pakai' : 'How to use'}
                    tipsLabel={lang === 'id' ? 'Tips' : 'Tips'}
                  />
                ))}
              </Box>,
              `group-${group.key}`
              )}
            </Fragment>
          ))}

          {search && !groups.length ? (
            <Box className="py-10 text-center text-sm" sx={{ color: 'text.secondary' }}>
              {lang === 'id' ? 'Tidak ada panduan yang cocok.' : 'Nothing in the guide matches.'}
            </Box>
          ) : null}
        </Box>
      </Box>
    </Box>
  );
}
