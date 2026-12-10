'use client';

import { useI18n } from '@/i18n';
import { GETTING_STARTED, GUIDE, IGuideItem, IGuideText } from '@/utils/guidance-content';
import { AI_DOES, AI_DOES_NOT, FAQ, FLOW, GLOSSARY, METRICS, OVERVIEW_INTRO, QUESTIONS, ROLES, ROUTINE, SAFETY } from '@/utils/guidance-overview';
import {
  ArrowForward as ArrowIcon,
  CheckCircleOutlined as YesIcon,
  ExpandMore as ExpandIcon,
  Cancel as NoIcon,
  NavigateNext as NavigateNextIcon,
  OpenInNew as OpenIcon,
  Search as SearchIcon,
  TipsAndUpdates as TipIcon
} from '@mui/icons-material';
import { Accordion, AccordionDetails, AccordionSummary, Box, Breadcrumbs, Button, InputAdornment, Tab, Tabs, TextField } from '@mui/material';
import Link from 'next/link';
import { Fragment, ReactElement, ReactNode, useEffect, useMemo, useState } from 'react';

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

type TabKey = 'overview' | 'menus' | 'metrics' | 'glossary' | 'faq';
const TABS: { key: TabKey; en: string; id: string }[] = [
  { key: 'overview', en: 'Overview', id: 'Gambaran umum' },
  { key: 'menus', en: 'How to use each menu', id: 'Cara pakai per menu' },
  { key: 'metrics', en: 'Reading the numbers', id: 'Membaca angka' },
  { key: 'glossary', en: 'Terms', id: 'Istilah' },
  { key: 'faq', en: 'FAQ', id: 'FAQ' }
];

const card = { bgcolor: 'background.paper', border: 1, borderColor: 'divider', boxShadow: '0 1px 2px rgba(15,23,42,0.05)' };

export default function GuidancePage(): ReactElement {
  const { t, lang } = useI18n();
  const id = lang === 'id';
  const pick = (text: IGuideText): string => (id ? text.id : text.en);
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState<TabKey>('overview');

  // #menus, #metrics ... open that tab, so a link can point at it.
  useEffect((): void => {
    const hash = window.location.hash.replace('#', '') as TabKey;
    if (TABS.some((x) => x.key === hash)) setTab(hash);
  }, []);
  const choose = (key: TabKey): void => {
    setTab(key);
    window.history.replaceState(null, '', `#${key}`);
  };

  const needle = search.trim().toLowerCase();
  const has = (...texts: (IGuideText | string | undefined)[]): boolean =>
    texts.some((x) => (typeof x === 'string' ? x : x ? `${x.en} ${x.id}` : '').toLowerCase().includes(needle));

  const groups = useMemo(() => {
    if (!needle) return GUIDE;
    const hay = (item: IGuideItem): string =>
      [item.title, item.purpose, ...item.steps, ...(item.tips ?? [])].map((x) => `${x.en} ${x.id}`).join(' ').toLowerCase() + (item.path ?? '');
    return GUIDE.map((group) => ({ ...group, items: group.items.filter((item) => hay(item).includes(needle)) })).filter((group) => group.items.length);
  }, [needle]);
  const metrics = needle ? METRICS.filter((m) => has(m.title, m.what, m.how, m.good)) : METRICS;
  const glossary = needle ? GLOSSARY.filter((x) => has(x.term, x.text)) : GLOSSARY;
  const faq = needle ? FAQ.filter((x) => has(x.q, x.a)) : FAQ;

  const section = (title: string, children: ReactNode, sectionId?: string, intro?: string): ReactElement => (
    <Box id={sectionId} className="scroll-mt-24">
      <Box className="mb-2 flex items-center gap-2">
        <Box className="h-5 w-1 rounded-full" sx={{ bgcolor: ACCENT }} />
        <Box className="text-xl font-bold">{title}</Box>
      </Box>
      {intro ? (
        <Box className="mb-3 max-w-4xl text-sm" sx={{ color: 'text.secondary' }}>
          {intro}
        </Box>
      ) : null}
      {children}
    </Box>
  );

  const menuGuide = (
    <Box className="grid gap-4" sx={{ gridTemplateColumns: { xs: '1fr', lg: '220px 1fr' } }}>
      <Box className="hidden lg:block">
        <Box className="sticky top-20 space-y-3 text-sm">
          {!needle ? (
            <a href="#guide-start" className="block font-semibold hover:underline">
              {id ? 'Mulai di sini (admin)' : 'Getting started (admin)'}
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
        {!needle
          ? section(
              id ? 'Mulai di sini: urutan setup (untuk admin)' : 'Getting started: setup order (for admins)',
              <Box className="grid gap-2" sx={{ gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))' }}>
                {GETTING_STARTED.map((step, index) => (
                  <Link key={index} href={step.path} className="block">
                    <Box className="h-full rounded-2xl p-3 transition-colors" sx={{ ...card, '&:hover': { borderColor: ACCENT } }}>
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
                    openLabel={id ? 'Buka' : 'Open'}
                    stepsLabel={id ? 'Cara pakai' : 'How to use'}
                    tipsLabel="Tips"
                  />
                ))}
              </Box>,
              `group-${group.key}`
            )}
          </Fragment>
        ))}
      </Box>
    </Box>
  );

  const metricGuide = (
    <Box className="grid gap-3" sx={{ gridTemplateColumns: { xs: '1fr', xl: 'repeat(2, 1fr)' } }}>
      {metrics.map((m) => (
        <Box key={m.key} id={`metric-${m.key}`} className="scroll-mt-24 rounded-2xl p-4" sx={card}>
          <Box className="flex flex-wrap items-start justify-between gap-2">
            <Box className="text-lg font-bold">{pick(m.title)}</Box>
            <Button component={Link} href={m.path} size="small" color="secondary" endIcon={<OpenIcon sx={{ fontSize: 14 }} />}>
              {id ? 'Buka' : 'Open'}
            </Button>
          </Box>
          <Box className="mt-1 text-sm font-medium">{pick(m.what)}</Box>
          <Box className="mt-3 text-xs font-bold tracking-wider uppercase" sx={{ color: 'text.secondary' }}>
            {id ? 'Cara menghitung' : 'How it is calculated'}
          </Box>
          <Box className="mt-1 text-sm leading-relaxed">
            <Rich text={pick(m.how)} />
          </Box>
          <Box className="mt-3 rounded-xl p-3 text-sm" sx={{ bgcolor: 'rgba(20,184,166,0.08)' }}>
            <Box className="mb-1 text-xs font-bold tracking-wider uppercase" sx={{ color: ACCENT }}>
              {id ? 'Cara membaca' : 'How to read it'}
            </Box>
            <Rich text={pick(m.good)} />
          </Box>
        </Box>
      ))}
    </Box>
  );

  const glossaryGuide = (
    <Box className="grid gap-2" sx={{ gridTemplateColumns: { xs: '1fr', md: 'repeat(2, 1fr)' } }}>
      {glossary.map((x) => (
        <Box key={x.term} className="rounded-xl p-3" sx={card}>
          <Box className="font-bold">{x.term}</Box>
          <Box className="mt-0.5 text-sm" sx={{ color: 'text.secondary' }}>
            {pick(x.text)}
          </Box>
        </Box>
      ))}
    </Box>
  );

  const faqGuide = (
    <Box className="max-w-4xl">
      {faq.map((x, index) => (
        <Accordion key={index} disableGutters defaultExpanded={!!needle} sx={{ ...card, '&:before': { display: 'none' }, mb: 1, borderRadius: '12px !important' }}>
          <AccordionSummary expandIcon={<ExpandIcon />}>
            <Box className="font-semibold">{pick(x.q)}</Box>
          </AccordionSummary>
          <AccordionDetails>
            <Box className="text-sm leading-relaxed" sx={{ color: 'text.secondary' }}>
              <Rich text={pick(x.a)} />
            </Box>
          </AccordionDetails>
        </Accordion>
      ))}
    </Box>
  );

  const overview = (
    <Box className="space-y-8">
      {section(
        id ? 'Apa itu AgenticSOC?' : 'What is AgenticSOC?',
        <Box className="max-w-4xl space-y-2 text-[15px] leading-relaxed">
          {OVERVIEW_INTRO.map((p, i) => (
            <p key={i}>
              <Rich text={pick(p)} />
            </p>
          ))}
        </Box>
      )}

      {section(
        id ? 'Cara kerjanya: perjalanan satu kejadian' : 'How it works: the journey of one event',
        <Box className="grid gap-2" sx={{ gridTemplateColumns: { xs: '1fr', md: 'repeat(3, 1fr)', xl: 'repeat(6, 1fr)' } }}>
          {FLOW.map((step, index) => (
            <Box key={index} className="relative h-full rounded-2xl p-3" sx={card}>
              <Box className="text-sm font-bold" sx={{ color: ACCENT }}>
                {pick(step.title)}
              </Box>
              <Box className="mt-1 text-sm" sx={{ color: 'text.secondary' }}>
                {pick(step.text)}
              </Box>
              {index < FLOW.length - 1 ? (
                <Box
                  className="absolute top-1/2 -right-3 z-10 hidden h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full xl:flex"
                  sx={{ bgcolor: ACCENT, color: '#fff' }}
                >
                  <ArrowIcon sx={{ fontSize: 14 }} />
                </Box>
              ) : null}
            </Box>
          ))}
        </Box>,
        undefined,
        id
          ? 'Dari log di sistem Anda sampai menjadi angka di laporan. AgenticSOC berperan di langkah 3 sampai 6.'
          : 'From a log on your systems to a number in a report. AgenticSOC plays its part in steps 3 to 6.'
      )}

      {section(
        id ? 'Siapa melakukan apa' : 'Who does what',
        <Box className="grid gap-2" sx={{ gridTemplateColumns: { xs: '1fr', md: 'repeat(2, 1fr)', xl: 'repeat(4, 1fr)' } }}>
          {ROLES.map((r, i) => (
            <Box key={i} className="rounded-2xl p-3" sx={card}>
              <Box className="font-bold">{pick(r.who)}</Box>
              <Box className="mt-1 text-sm" sx={{ color: 'text.secondary' }}>
                {pick(r.does)}
              </Box>
            </Box>
          ))}
        </Box>
      )}

      {section(
        id ? 'Pertanyaan yang bisa dijawab AgenticSOC' : 'Questions AgenticSOC answers',
        <Box className="overflow-hidden rounded-2xl" sx={card}>
          {QUESTIONS.map((x, i) => (
            <Box
              key={i}
              className="grid gap-2 p-3"
              sx={{ gridTemplateColumns: { xs: '1fr', md: '1.1fr 1.6fr auto' }, borderTop: i ? 1 : 0, borderColor: 'divider', alignItems: 'center' }}
            >
              <Box className="font-semibold">{pick(x.q)}</Box>
              <Box className="text-sm" sx={{ color: 'text.secondary' }}>
                {pick(x.a)}
              </Box>
              <Button component={Link} href={x.path} size="small" variant="outlined" color="secondary" endIcon={<OpenIcon sx={{ fontSize: 14 }} />}>
                {pick(x.page)}
              </Button>
            </Box>
          ))}
        </Box>,
        undefined,
        id ? 'Pertanyaan umum dari pimpinan, dan halaman yang menjawabnya.' : 'Common questions from leadership, and the page that answers each.'
      )}

      {section(
        id ? 'Peran AI' : 'The role of AI',
        <Box className="grid gap-3" sx={{ gridTemplateColumns: { xs: '1fr', md: 'repeat(2, 1fr)' } }}>
          <Box className="rounded-2xl p-4" sx={card}>
            <Box className="mb-2 font-bold">{id ? 'Yang dilakukan AI' : 'What AI does'}</Box>
            {AI_DOES.map((x, i) => (
              <Box key={i} className="mb-1.5 flex gap-2 text-sm">
                <YesIcon sx={{ fontSize: 18, color: 'success.main' }} />
                <span>{pick(x)}</span>
              </Box>
            ))}
          </Box>
          <Box className="rounded-2xl p-4" sx={card}>
            <Box className="mb-2 font-bold">{id ? 'Yang tidak dilakukan AI' : 'What AI does not do'}</Box>
            {AI_DOES_NOT.map((x, i) => (
              <Box key={i} className="mb-1.5 flex gap-2 text-sm">
                <NoIcon sx={{ fontSize: 18, color: 'error.main' }} />
                <span>{pick(x)}</span>
              </Box>
            ))}
          </Box>
        </Box>,
        undefined,
        id
          ? 'AI adalah asisten untuk analis, bukan pengambil keputusan.'
          : 'AI is an assistant to the analysts, not a decision maker.'
      )}

      {section(
        id ? 'Keamanan dan privasi' : 'Security and privacy',
        <Box className="grid gap-2" sx={{ gridTemplateColumns: { xs: '1fr', md: 'repeat(2, 1fr)' } }}>
          {SAFETY.map((x, i) => (
            <Box key={i} className="rounded-2xl p-3 text-sm leading-relaxed" sx={card}>
              <Rich text={pick(x)} />
            </Box>
          ))}
        </Box>
      )}

      {section(
        id ? 'Rutinitas yang disarankan' : 'A suggested routine',
        <Box className="grid gap-3" sx={{ gridTemplateColumns: { xs: '1fr', md: 'repeat(3, 1fr)' } }}>
          {ROUTINE.map((r, i) => (
            <Box key={i} className="rounded-2xl p-4" sx={card}>
              <Box className="text-lg font-bold" sx={{ color: ACCENT }}>
                {pick(r.when)}
              </Box>
              <Box className="mb-2 text-xs font-semibold tracking-wider uppercase" sx={{ color: 'text.secondary' }}>
                {pick(r.who)}
              </Box>
              {r.items.map((x, j) => (
                <Box key={j} className="mb-1.5 text-sm">
                  • <Rich text={pick(x)} />
                </Box>
              ))}
            </Box>
          ))}
        </Box>
      )}

      <Box className="flex flex-wrap gap-2">
        <Button variant="contained" color="secondary" onClick={(): void => choose('metrics')}>
          {id ? 'Lanjut: membaca angka' : 'Next: reading the numbers'}
        </Button>
        <Button variant="outlined" color="secondary" onClick={(): void => choose('menus')}>
          {id ? 'Cara pakai per menu' : 'How to use each menu'}
        </Button>
      </Box>
    </Box>
  );

  const nothing = needle && !groups.length && !metrics.length && !glossary.length && !faq.length;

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
          {id
            ? 'Panduan AgenticSOC untuk semua orang: mulai dari gambaran umum untuk pimpinan dan client, cara membaca angka, sampai cara pakai setiap menu. Menu yang tidak bisa Anda buka tetap dijelaskan, tetapi tombol "Buka" butuh izin yang sesuai.'
            : 'The AgenticSOC guide for everyone: an overview for leadership and clients, how to read the numbers, and how to use every menu. Menus you cannot open are still described, but "Open" needs the matching permission.'}
        </Box>
        <TextField
          size="small"
          value={search}
          onChange={(e): void => setSearch(e.target.value)}
          placeholder={id ? 'Cari di seluruh panduan, misalnya "SLA", "false positive" atau "playbook"' : 'Search the whole guide, for example "SLA", "false positive" or "playbook"'}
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

      {needle ? (
        <Box className="space-y-6">
          {groups.length ? section(id ? 'Cara pakai per menu' : 'How to use each menu', menuGuide) : null}
          {metrics.length ? section(id ? 'Membaca angka' : 'Reading the numbers', metricGuide) : null}
          {glossary.length ? section(id ? 'Istilah' : 'Terms', glossaryGuide) : null}
          {faq.length ? section('FAQ', faqGuide) : null}
          {nothing ? (
            <Box className="py-10 text-center text-sm" sx={{ color: 'text.secondary' }}>
              {id ? 'Tidak ada panduan yang cocok.' : 'Nothing in the guide matches.'}
            </Box>
          ) : null}
        </Box>
      ) : (
        <>
          <Box sx={{ borderBottom: 1, borderColor: 'divider' }}>
            <Tabs value={tab} onChange={(_e, v: TabKey): void => choose(v)} variant="scrollable" allowScrollButtonsMobile>
              {TABS.map((x) => (
                <Tab key={x.key} value={x.key} label={id ? x.id : x.en} sx={{ textTransform: 'none', fontWeight: 600 }} />
              ))}
            </Tabs>
          </Box>
          {tab === 'overview' ? overview : null}
          {tab === 'menus' ? menuGuide : null}
          {tab === 'metrics'
            ? section(
                id ? 'Membaca angka' : 'Reading the numbers',
                metricGuide,
                undefined,
                id
                  ? 'Arti angka-angka utama di AgenticSOC, cara menghitungnya, dan cara membacanya.'
                  : 'What the main AgenticSOC numbers mean, how they are calculated and how to read them.'
              )
            : null}
          {tab === 'glossary' ? section(id ? 'Istilah' : 'Terms', glossaryGuide, undefined, id ? 'Istilah yang sering muncul, dalam bahasa sederhana.' : 'Terms you will meet, in plain words.') : null}
          {tab === 'faq' ? section(id ? 'Pertanyaan yang sering diajukan' : 'Frequently asked questions', faqGuide) : null}
        </>
      )}
    </Box>
  );
}
