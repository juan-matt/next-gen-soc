// Guidance for readers who are not deep in the technical side (a client, a CISO,
// a manager): what AgenticSOC is, how it works, how to read its numbers, the
// terms it uses and common questions. English and Indonesian. **bold** is
// rendered by the page.
import { IGuideText } from '@/utils/guidance-content';

const g = (en: string, id: string): IGuideText => ({ en, id });

export const OVERVIEW_INTRO: IGuideText[] = [
  g(
    'AgenticSOC is the working platform of the SOC (Security Operations Center) team that watches your systems for cyber attacks. It does not replace your security tools: it sits on top of them and shows, in one place, **what is being watched, what was found, how fast the team responded and where the gaps are**.',
    'AgenticSOC adalah platform kerja tim SOC (Security Operations Center) yang mengawasi sistem Anda dari serangan siber. AgenticSOC tidak menggantikan tools keamanan Anda: ia berada di atasnya dan menampilkan, di satu tempat, **apa yang diawasi, apa yang ditemukan, seberapa cepat tim merespons, dan di mana celahnya**.'
  ),
  g(
    'Think of it as the control room: Google SecOps (the SIEM) collects and searches the logs, Jira holds the incident tickets, and AgenticSOC ties them together with the detection rules, threat intelligence, health checks and reports the SOC needs every day. AI helps the analysts read and summarise faster; people still make the decisions.',
    'Bayangkan sebagai ruang kontrol: Google SecOps (SIEM) mengumpulkan dan mencari log, Jira menyimpan tiket insiden, dan AgenticSOC menyatukan semuanya dengan rule deteksi, threat intelligence, pengecekan kesehatan log, dan laporan yang dibutuhkan SOC setiap hari. AI membantu analis membaca dan merangkum lebih cepat; keputusan tetap di tangan manusia.'
  )
];

// The journey of one event, from your systems to a report.
export const FLOW: { title: IGuideText; text: IGuideText }[] = [
  {
    title: g('1. Your systems send logs', '1. Sistem Anda mengirim log'),
    text: g(
      'Firewalls, servers, laptops (EDR), Microsoft 365, cloud and other systems send their activity records (logs) through a collector such as BindPlane.',
      'Firewall, server, laptop (EDR), Microsoft 365, cloud, dan sistem lain mengirim catatan aktivitasnya (log) lewat collector seperti BindPlane.'
    )
  },
  {
    title: g('2. Google SecOps stores and normalises', '2. Google SecOps menyimpan dan menyeragamkan'),
    text: g(
      'Every log is translated into one common format (UDM), so a login from Windows and a login from Microsoft 365 look the same and can be searched together.',
      'Setiap log diterjemahkan ke satu format yang sama (UDM), sehingga login dari Windows dan login dari Microsoft 365 terlihat sama dan bisa dicari bersama.'
    )
  },
  {
    title: g('3. Detection rules watch 24/7', '3. Rule deteksi mengawasi 24/7'),
    text: g(
      'Rules describe suspicious behaviour (for example many failed logins followed by a success). When a rule matches, SecOps raises an alert. AgenticSOC keeps the library of rules and shows which attacks they cover.',
      'Rule menggambarkan perilaku mencurigakan (misalnya banyak login gagal lalu satu berhasil). Saat rule cocok, SecOps memunculkan alert. AgenticSOC menyimpan pustaka rule dan menunjukkan serangan apa saja yang tercakup.'
    )
  },
  {
    title: g('4. Analysts triage, AI assists', '4. Analis memeriksa, AI membantu'),
    text: g(
      'An analyst checks each alert: real attack (true positive) or false alarm (false positive)? AI triage gathers the related events and reputation data and suggests a verdict; the analyst decides.',
      'Analis memeriksa setiap alert: serangan nyata (true positive) atau alarm palsu (false positive)? AI triage mengumpulkan event terkait dan data reputasi lalu memberi saran; analis yang memutuskan.'
    )
  },
  {
    title: g('5. Ticket, notify, respond', '5. Tiket, notifikasi, respons'),
    text: g(
      'Real incidents become Jira tickets with a priority (P1 Critical to P4 Low). You are notified, the threat is contained and fixed, and every time stamp is recorded.',
      'Insiden nyata menjadi tiket Jira dengan prioritas (P1 Kritis sampai P4 Rendah). Anda diberi notifikasi, ancaman dibatasi dan diperbaiki, dan setiap waktunya dicatat.'
    )
  },
  {
    title: g('6. Measure and improve', '6. Ukur dan perbaiki'),
    text: g(
      'AgenticSOC turns all of this into numbers: response times against SLA, false alarm rate, log health, ATT&CK coverage. Gaps lead to new rules, tuned rules or fixed log sources.',
      'AgenticSOC mengubah semua ini menjadi angka: waktu respons dibanding SLA, tingkat alarm palsu, kesehatan log, cakupan ATT&CK. Celah yang ditemukan menjadi rule baru, rule yang disetel ulang, atau log source yang diperbaiki.'
    )
  }
];

// Who does what.
export const ROLES: { who: IGuideText; does: IGuideText }[] = [
  {
    who: g('Your organisation', 'Organisasi Anda'),
    does: g(
      'Owns the systems, keeps log sources sending, decides on containment (for example isolating a laptop or disabling an account), approves changes such as log filtering.',
      'Pemilik sistem, menjaga log source tetap mengirim, memutuskan tindakan penahanan (misalnya mengisolasi laptop atau menonaktifkan akun), menyetujui perubahan seperti filtering log.'
    )
  },
  {
    who: g('Google SecOps', 'Google SecOps'),
    does: g('Stores the logs, runs the detection rules, raises alerts and cases. It is the system of record for security events.', 'Menyimpan log, menjalankan rule deteksi, memunculkan alert dan case. Ini sumber data utama event keamanan.')
  },
  {
    who: g('SOC team', 'Tim SOC'),
    does: g(
      'Watches alerts 24/7, investigates, creates tickets, notifies you, writes and tunes rules, hunts for threats the rules may miss.',
      'Memantau alert 24/7, investigasi, membuat tiket, memberi notifikasi, menulis dan menyetel rule, serta berburu ancaman yang mungkin terlewat oleh rule (threat hunting).'
    )
  },
  {
    who: g('AgenticSOC', 'AgenticSOC'),
    does: g(
      'The SOC team\'s workspace: rule library and coverage, threat intelligence, log health, metrics and reports, AI assistance. It reads SecOps and Jira; it does not change your systems.',
      'Ruang kerja tim SOC: pustaka rule dan cakupan, threat intelligence, kesehatan log, metrik dan laporan, bantuan AI. AgenticSOC membaca SecOps dan Jira; tidak mengubah sistem Anda.'
    )
  }
];

// Questions a CISO asks, and where the answer is.
export const QUESTIONS: { q: IGuideText; a: IGuideText; path: string; page: IGuideText }[] = [
  {
    q: g('How fast does the SOC respond, and do we meet the SLA?', 'Seberapa cepat SOC merespons, dan apakah SLA terpenuhi?'),
    a: g(
      'Response times per stage (acknowledge, notify, remediate) against the target of each priority, with the incidents that breached it.',
      'Waktu respons per tahap (acknowledge, notify, remediate) dibanding target tiap prioritas, beserta insiden yang melewatinya.'
    ),
    path: '/demc/soc-metrics',
    page: g('SOC Metrics', 'SOC Metrics')
  },
  {
    q: g('Are all our systems actually sending logs?', 'Apakah semua sistem kami benar-benar mengirim log?'),
    a: g('Which log sources are down right now, and the share of time each was sending (ingestion SLA).', 'Log source mana yang sedang mati, dan persentase waktu tiap sumber mengirim log (SLA ingestion).'),
    path: '/demc/manage/tenant',
    page: g('Tenants', 'Tenants')
  },
  {
    q: g('Is the data good enough to detect attacks?', 'Apakah datanya cukup baik untuk mendeteksi serangan?'),
    a: g(
      'A score per log type: gaps, delay, unparsed events and missing fields that rules need.',
      'Skor per log type: gap, delay, event yang tidak ter-parse, dan field yang dibutuhkan rule tapi kosong.'
    ),
    path: '/demc/log-health/quality',
    page: g('Log Data Quality', 'Kualitas Data Log')
  },
  {
    q: g('Are we paying to store logs nobody uses?', 'Apakah kami membayar penyimpanan log yang tidak dipakai?'),
    a: g(
      'Noisy events no rule reads, with the estimated saving if they are dropped, sampled or aggregated at the collector.',
      'Event berisik yang tidak dibaca rule mana pun, beserta perkiraan penghematan jika di-drop, disampel, atau diagregasi di collector.'
    ),
    path: '/demc/log-health/filtering',
    page: g('Log Filtering', 'Filtering Log')
  },
  {
    q: g('Which attack techniques can we detect, and which not?', 'Teknik serangan apa yang bisa kami deteksi, dan mana yang belum?'),
    a: g('The MITRE ATT&CK matrix coloured by live rules, per client.', 'Matriks MITRE ATT&CK yang diwarnai sesuai rule yang aktif, per client.'),
    path: '/demc/use-case/coverage',
    page: g('Coverage', 'Coverage')
  },
  {
    q: g('Do our detections really work?', 'Apakah deteksi kami benar-benar bekerja?'),
    a: g(
      'Controlled attack simulations on a test machine, then a check that the expected alert really fired.',
      'Simulasi serangan terkendali di mesin test, lalu dicek apakah alert yang diharapkan benar-benar muncul.'
    ),
    path: '/demc/use-case/validation',
    page: g('Detection Validation', 'Detection Validation')
  },
  {
    q: g('Which threats are relevant to a company like ours?', 'Ancaman apa yang relevan untuk perusahaan seperti kami?'),
    a: g('A threat profile: likely attacker groups for your sector and country, their techniques, and our gaps against them.', 'Profil ancaman: kelompok penyerang yang mungkin menyasar sektor dan negara Anda, tekniknya, dan celah kita terhadapnya.'),
    path: '/demc/threat-intel/modelling',
    page: g('Threat Modelling', 'Threat Modelling')
  },
  {
    q: g('Is there news about a product we use being attacked?', 'Apakah ada berita produk yang kami pakai sedang diserang?'),
    a: g('Security news matched to the vendors and products of each client, with an AI summary and indicators.', 'Berita keamanan yang dicocokkan dengan vendor dan produk tiap client, dengan ringkasan AI dan indikator.'),
    path: '/demc/threat-intel/overview',
    page: g('Threat Intel Overview', 'Threat Intel Overview')
  },
  {
    q: g('What incidents are open right now?', 'Insiden apa yang sedang terbuka sekarang?'),
    a: g('Every Jira ticket, live, filtered by client, status and priority.', 'Semua tiket Jira, langsung dari Jira, bisa difilter per client, status, dan prioritas.'),
    path: '/demc/other/all-tickets',
    page: g('All Tickets', 'Semua Tiket')
  },
  {
    q: g('Is this IP address or website dangerous?', 'Apakah IP atau website ini berbahaya?'),
    a: g('One check across many reputation sources with a verdict.', 'Satu pengecekan ke banyak sumber reputasi dengan satu kesimpulan.'),
    path: '/demc/other/ioc-check',
    page: g('IP / URL / Domain / CVE check', 'Cek IP / URL / Domain / CVE')
  }
];

// Safety and privacy, in plain words.
export const SAFETY: IGuideText[] = [
  g(
    '**Read-only on your security tools.** AgenticSOC reads Google SecOps and Jira. The only change it can make in SecOps is switching a detection rule on or off (live / alerting), done by an authorised person. It never changes a collector, a firewall or an endpoint.',
    '**Hanya membaca tools keamanan Anda.** AgenticSOC membaca Google SecOps dan Jira. Satu-satunya perubahan yang bisa dilakukan di SecOps adalah menyalakan atau mematikan rule deteksi (live / alerting), oleh orang yang berwenang. AgenticSOC tidak pernah mengubah collector, firewall, atau endpoint.'
  ),
  g(
    '**Recommendations, not actions.** Log filtering, rule drafts and AI verdicts are proposals. A person reviews and applies them.',
    '**Rekomendasi, bukan tindakan.** Filtering log, draft rule, dan verdict AI adalah usulan. Manusia yang meninjau dan menerapkannya.'
  ),
  g(
    '**Access by permission.** Every menu has a "view" and a "manage" permission. People only see what they are given, and the AI assistant answers only from data the person may see.',
    '**Akses sesuai izin.** Setiap menu punya izin "view" dan "manage". Orang hanya melihat yang diberikan kepadanya, dan asisten AI hanya menjawab dari data yang boleh dilihat orang tersebut.'
  ),
  g(
    '**Strong login.** Two-factor authentication (code from a phone app), lock-out after wrong passwords, and an audit log of who changed what.',
    '**Login yang kuat.** Autentikasi dua faktor (kode dari aplikasi di ponsel), penguncian setelah salah password, dan audit log siapa mengubah apa.'
  ),
  g(
    '**Secrets are encrypted.** Keys for SecOps, Jira and other tools are stored encrypted and never shown again in the browser.',
    '**Rahasia dienkripsi.** Key untuk SecOps, Jira, dan tools lain disimpan terenkripsi dan tidak pernah ditampilkan lagi di browser.'
  ),
  g(
    '**Careful with AI.** Only what a task needs is sent to the AI provider: for Log Health only counts and scores, never raw logs. Threat intel from MISP and AbuseIPDB results are not sent to the AI chat.',
    '**Hati-hati dengan AI.** Hanya data yang dibutuhkan suatu tugas yang dikirim ke penyedia AI: untuk Log Health hanya angka dan skor, tidak pernah raw log. Data MISP dan hasil AbuseIPDB tidak dikirim ke AI chat.'
  ),
  g(
    '**A safe place to learn.** The Demo Environment is a full copy with made-up clients, for training and demos, separate from real data.',
    '**Tempat aman untuk belajar.** Demo Environment adalah salinan lengkap dengan client fiktif, untuk pelatihan dan demo, terpisah dari data asli.'
  )
];

export const AI_DOES: IGuideText[] = [
  g('Summarises an alert or case and suggests a verdict with its reasons.', 'Merangkum alert atau case dan menyarankan verdict beserta alasannya.'),
  g('Summarises threat news and pulls out indicators (IPs, domains, file hashes).', 'Merangkum berita ancaman dan mengambil indikatornya (IP, domain, hash file).'),
  g('Writes first drafts of detection rules and hunting queries.', 'Menulis draft awal rule deteksi dan query threat hunting.'),
  g('Builds a threat profile from public information about a company.', 'Menyusun profil ancaman dari informasi publik tentang perusahaan.'),
  g('Answers questions about AgenticSOC data in AI Chat, read-only.', 'Menjawab pertanyaan tentang data AgenticSOC di AI Chat, hanya membaca.'),
  g('Comments on the Log Health results and what to fix first.', 'Memberi penilaian hasil Log Health dan apa yang perlu diperbaiki lebih dulu.')
];

export const AI_DOES_NOT: IGuideText[] = [
  g('Close, escalate or change a case or ticket by itself.', 'Menutup, mengeskalasi, atau mengubah case atau tiket sendiri.'),
  g('Deploy a rule or change a collector, firewall or account.', 'Men-deploy rule atau mengubah collector, firewall, atau akun.'),
  g('Make up evidence: it works only from the data AgenticSOC collected and shows that data.', 'Mengarang bukti: AI hanya bekerja dari data yang dikumpulkan AgenticSOC dan menampilkan data tersebut.'),
  g('Replace the analyst: every AI output is a suggestion a person checks.', 'Menggantikan analis: setiap hasil AI adalah saran yang diperiksa manusia.')
];

// A suggested rhythm per role.
export const ROUTINE: { when: IGuideText; who: IGuideText; items: IGuideText[] }[] = [
  {
    when: g('Every day', 'Setiap hari'),
    who: g('SOC analyst / shift lead', 'Analis SOC / shift lead'),
    items: [
      g('**Home**: open tickets, log sources down, new threat news.', '**Home**: tiket terbuka, log source mati, berita ancaman baru.'),
      g('**SecOps Cases & Alerts** with AI triage for new alerts.', '**SecOps Cases & Alerts** dengan AI triage untuk alert baru.'),
      g('**Tenants**: chase log sources that stopped sending.', '**Tenants**: tindak lanjuti log source yang berhenti mengirim.')
    ]
  },
  {
    when: g('Every week', 'Setiap minggu'),
    who: g('SOC lead / detection engineer', 'SOC lead / detection engineer'),
    items: [
      g('**SOC Metrics**: SLA breaches and the noisiest rules to tune.', '**SOC Metrics**: pelanggaran SLA dan rule paling berisik untuk disetel.'),
      g('**Threat Intel** and **Threat Hunting** for new campaigns.', '**Threat Intel** dan **Threat Hunting** untuk kampanye serangan baru.'),
      g('**Log Data Quality**: run the analysis, fix the lowest scores.', '**Kualitas Data Log**: jalankan analisis, perbaiki skor terendah.')
    ]
  },
  {
    when: g('Every month / quarter', 'Setiap bulan / kuartal'),
    who: g('CISO / service manager', 'CISO / service manager'),
    items: [
      g('**SOC Metrics** health score and trend, per client.', 'Skor kesehatan dan tren di **SOC Metrics**, per client.'),
      g('**Coverage** against the **Threat Modelling** profile: are the likely attacks covered?', '**Coverage** dibanding profil **Threat Modelling**: apakah serangan yang paling mungkin sudah tercakup?'),
      g('**Detection Validation** results and **Log Filtering** decisions (cost vs visibility).', 'Hasil **Detection Validation** dan keputusan **Filtering Log** (biaya vs visibilitas).')
    ]
  }
];

// How to read the numbers.
export interface IMetricGuide {
  key: string;
  title: IGuideText;
  what: IGuideText;
  how: IGuideText;
  good: IGuideText;
  path: string;
}

export const METRICS: IMetricGuide[] = [
  {
    key: 'priority',
    title: g('Priority P1 to P4', 'Prioritas P1 sampai P4'),
    what: g('How urgent an incident is.', 'Seberapa mendesak sebuah insiden.'),
    how: g(
      '**P1 (Critical)**: active attack or major impact, act now. **P2 (High)**: serious, same day. **P3 (Medium)**: needs attention within days. **P4 (Low)**: minor or informational. Jira priorities such as Highest, High, Medium, Low are mapped to these.',
      '**P1 (Kritis)**: serangan aktif atau dampak besar, tindak segera. **P2 (Tinggi)**: serius, di hari yang sama. **P3 (Sedang)**: perlu perhatian dalam beberapa hari. **P4 (Rendah)**: kecil atau informasi. Prioritas Jira seperti Highest, High, Medium, Low dipetakan ke sini.'
    ),
    good: g(
      'Default response targets: P1 acknowledge 10 min, notify 30 min, remediate 4 h. P2 30 min / 1 h / 12 h. P3 1 h / 2 h / 2 days. P4 4 h / 8 h / 4 days. They can be changed in SOC Metrics > Settings.',
      'Target respons default: P1 acknowledge 10 menit, notify 30 menit, remediate 4 jam. P2 30 menit / 1 jam / 12 jam. P3 1 jam / 2 jam / 2 hari. P4 4 jam / 8 jam / 4 hari. Bisa diubah di SOC Metrics > Settings.'
    ),
    path: '/demc/soc-metrics'
  },
  {
    key: 'stages',
    title: g('Response times (MTTD, MTTA, MTTR)', 'Waktu respons (MTTD, MTTA, MTTR)'),
    what: g('How long each step of handling an incident took, on average.', 'Berapa lama tiap langkah penanganan insiden, rata-rata.'),
    how: g(
      '**Detect**: from the first malicious event to the alert. **Acknowledge**: from the alert until an analyst picks it up. **Notify**: until you were told. **Contain**: until the threat was stopped from spreading. **Remediate**: until it was fixed. **Close**: until the ticket was closed. All except Detect are counted from the moment of detection.',
      '**Detect**: dari event berbahaya pertama sampai alert. **Acknowledge**: dari alert sampai analis mengambilnya. **Notify**: sampai Anda diberi tahu. **Contain**: sampai ancaman dicegah menyebar. **Remediate**: sampai diperbaiki. **Close**: sampai tiket ditutup. Semua kecuali Detect dihitung sejak saat terdeteksi.'
    ),
    good: g('Lower is better. Look at the trend and at P1/P2 first.', 'Makin kecil makin baik. Lihat trennya, dan dahulukan P1/P2.'),
    path: '/demc/soc-metrics'
  },
  {
    key: 'sla',
    title: g('SLA attainment', 'Pencapaian SLA'),
    what: g('Share of incidents handled within the target time of their priority.', 'Persentase insiden yang ditangani dalam target waktu prioritasnya.'),
    how: g(
      'An incident meets its SLA when every measured stage with a target (acknowledge, notify, remediate) is within target. One late stage counts as a breach.',
      'Sebuah insiden memenuhi SLA jika setiap tahap yang terukur dan punya target (acknowledge, notify, remediate) berada dalam target. Satu tahap terlambat dihitung sebagai pelanggaran.'
    ),
    good: g('Aim for 95% or more. Every breach is listed so you can see why.', 'Targetkan 95% atau lebih. Setiap pelanggaran dicantumkan sehingga alasannya bisa dilihat.'),
    path: '/demc/soc-metrics'
  },
  {
    key: 'fp',
    title: g('False positive rate', 'Tingkat false positive'),
    what: g('Share of investigated alerts that turned out to be false alarms.', 'Persentase alert yang diinvestigasi dan ternyata alarm palsu.'),
    how: g(
      'False positives / (true positives + false positives + benign). Benign means real activity that is allowed (for example an admin running a scan).',
      'False positive / (true positive + false positive + benign). Benign berarti aktivitas nyata yang memang diizinkan (misalnya admin menjalankan scan).'
    ),
    good: g(
      'Lower is better: many false alarms tire analysts and slow the response to real ones. The noisiest rules are listed in SOC Metrics for tuning.',
      'Makin rendah makin baik: banyak alarm palsu membuat analis lelah dan memperlambat respons ke yang asli. Rule paling berisik dicantumkan di SOC Metrics untuk disetel.'
    ),
    path: '/demc/soc-metrics'
  },
  {
    key: 'health',
    title: g('SOC health score', 'Skor kesehatan SOC'),
    what: g('One number from 0 to 100 that summarises the SOC.', 'Satu angka 0 sampai 100 yang merangkum kondisi SOC.'),
    how: g(
      'Weighted mix: SLA attainment 40%, precision (100 − false positive rate) 20%, log ingestion SLA 20%, ATT&CK coverage 20%. Parts without data are left out and the rest re-weighted.',
      'Gabungan berbobot: pencapaian SLA 40%, presisi (100 − tingkat false positive) 20%, SLA ingestion log 20%, cakupan ATT&CK 20%. Bagian tanpa data tidak dihitung dan sisanya dibobot ulang.'
    ),
    good: g('Use it for the trend. When it moves, open the part that moved.', 'Gunakan untuk melihat tren. Saat angkanya berubah, buka bagian yang berubah.'),
    path: '/demc/soc-metrics'
  },
  {
    key: 'ingestion',
    title: g('Ingestion SLA', 'SLA ingestion'),
    what: g('Share of time each monitored log source was sending logs.', 'Persentase waktu setiap log source yang dipantau mengirim log.'),
    how: g(
      'Down time comes from log absence alerts (a source stops sending for longer than expected), from start to end, or until now while still open.',
      'Waktu mati berasal dari alert log absence (sumber berhenti mengirim lebih lama dari seharusnya), dari mulai sampai selesai, atau sampai sekarang jika masih terbuka.'
    ),
    good: g('Target 99% by default, per client. A source that is down means the SOC is blind there.', 'Target default 99%, per client. Sumber yang mati berarti SOC buta di sana.'),
    path: '/demc/manage/tenant'
  },
  {
    key: 'coverage',
    title: g('ATT&CK coverage', 'Cakupan ATT&CK'),
    what: g('Share of MITRE ATT&CK techniques covered by at least one live detection rule.', 'Persentase teknik MITRE ATT&CK yang dicakup minimal satu rule deteksi yang aktif.'),
    how: g(
      'Each rule is mapped to the techniques it detects. A technique counts as covered for a client when a rule mapped to it is live there.',
      'Setiap rule dipetakan ke teknik yang dideteksinya. Sebuah teknik dihitung tercakup untuk client jika ada rule yang dipetakan ke teknik itu dan aktif di sana.'
    ),
    good: g(
      '100% is neither possible nor the goal. What matters is covering the techniques your likely attackers use: compare with the Threat Modelling profile.',
      '100% tidak mungkin dan bukan tujuannya. Yang penting adalah mencakup teknik yang dipakai penyerang yang paling mungkin: bandingkan dengan profil Threat Modelling.'
    ),
    path: '/demc/use-case/coverage'
  },
  {
    key: 'log-score',
    title: g('Log Health score', 'Skor Log Health'),
    what: g('How usable the logs of one log type are for detection, from 0 to 100.', 'Seberapa layak log dari satu log type untuk deteksi, dari 0 sampai 100.'),
    how: g(
      'Starts at 100. Points are taken off when the source went silent, volume dropped or spiked, events arrive late, the parser does not recognise events, or fields that rules need are empty. The exact values are in Log Health > Scoring Settings.',
      'Mulai dari 100. Poin dikurangi jika sumber berhenti, volume turun atau melonjak, event datang terlambat, parser tidak mengenali event, atau field yang dibutuhkan rule kosong. Nilai pastinya ada di Log Health > Pengaturan Skor.'
    ),
    good: g('85 or more is Good, 60 to 84 Needs work, below 60 Poor (default bands).', '85 ke atas Baik, 60 sampai 84 Perlu perbaikan, di bawah 60 Buruk (rentang default).'),
    path: '/demc/log-health/scoring'
  },
  {
    key: 'validation',
    title: g('Detection Validation results', 'Hasil Detection Validation'),
    what: g('What happened when an attack was simulated.', 'Apa yang terjadi saat serangan disimulasikan.'),
    how: g(
      '**Validated**: the expected rule fired. **Detected (other rule)**: something else caught it. **Missed**: rules exist but nothing fired, so a rule or a log source needs fixing. **Gap**: no rule exists for it yet.',
      '**Validated**: rule yang diharapkan muncul. **Detected (other rule)**: rule lain yang menangkapnya. **Missed**: rule ada tapi tidak ada yang muncul, jadi rule atau log source perlu diperbaiki. **Gap**: belum ada rule untuk itu.'
    ),
    good: g('Missed and Gap are the action list; each can become a rule draft.', 'Missed dan Gap adalah daftar tindakan; masing-masing bisa dijadikan draft rule.'),
    path: '/demc/use-case/validation'
  }
];

export const GLOSSARY: { term: string; text: IGuideText }[] = [
  { term: 'SOC', text: g('Security Operations Center: the team that watches for and responds to cyber attacks.', 'Security Operations Center: tim yang memantau dan merespons serangan siber.') },
  { term: 'SIEM', text: g('The system that collects logs from everywhere, searches them and runs detection rules. Here: Google SecOps.', 'Sistem yang mengumpulkan log dari mana saja, mencarinya, dan menjalankan rule deteksi. Di sini: Google SecOps.') },
  { term: 'SOAR', text: g('Automation for the SOC: cases, playbooks and steps that run automatically when an alert arrives.', 'Otomasi untuk SOC: case, playbook, dan langkah yang berjalan otomatis saat alert masuk.') },
  { term: 'Google SecOps (Chronicle)', text: g('Google\'s security platform: SIEM and SOAR together.', 'Platform keamanan Google: SIEM dan SOAR sekaligus.') },
  { term: 'Log', text: g('A record of something that happened on a system: a login, a connection, a file opened.', 'Catatan sesuatu yang terjadi di sistem: login, koneksi, file dibuka.') },
  { term: 'Log source / log type', text: g('A system that sends logs (for example one firewall), and the kind of log it sends (for example FORTINET_FIREWALL).', 'Sistem yang mengirim log (misalnya satu firewall), dan jenis log yang dikirim (misalnya FORTINET_FIREWALL).') },
  { term: 'Collector (BindPlane, Cribl)', text: g('Software that gathers logs and forwards them to SecOps. It can also filter or reduce them.', 'Software yang mengumpulkan log dan meneruskannya ke SecOps. Bisa juga memfilter atau mengurangi log.') },
  { term: 'Parser', text: g('Translates a raw log into the common UDM format. When it fails, the event becomes GENERIC_EVENT.', 'Menerjemahkan log mentah ke format UDM. Jika gagal, event menjadi GENERIC_EVENT.') },
  { term: 'UDM', text: g('Unified Data Model: the one format SecOps uses for every log, so they can be searched together.', 'Unified Data Model: satu format yang dipakai SecOps untuk semua log, sehingga bisa dicari bersama.') },
  { term: 'Ingestion delay', text: g('Time between an event happening and SecOps receiving it. Long delays mean late alerts.', 'Selang waktu antara event terjadi dan diterima SecOps. Delay panjang berarti alert terlambat.') },
  { term: 'Detection rule (YARA-L)', text: g('A written description of suspicious behaviour that SecOps checks all the time. YARA-L is the language SecOps rules are written in.', 'Deskripsi tertulis perilaku mencurigakan yang terus dicek SecOps. YARA-L adalah bahasa penulisan rule SecOps.') },
  { term: 'Use case', text: g('A detection goal (for example "brute force login"), implemented by one or more rules.', 'Tujuan deteksi (misalnya "brute force login"), diwujudkan oleh satu atau lebih rule.') },
  { term: 'Alert / case', text: g('An alert is one rule match. A case groups related alerts for investigation.', 'Alert adalah satu kecocokan rule. Case mengelompokkan alert terkait untuk diinvestigasi.') },
  { term: 'Incident', text: g('A confirmed security problem that needs a response, tracked as a Jira ticket.', 'Masalah keamanan yang sudah dikonfirmasi dan perlu ditangani, dicatat sebagai tiket Jira.') },
  { term: 'True / false positive, benign', text: g('True positive: a real threat. False positive: a false alarm. Benign: real but allowed activity.', 'True positive: ancaman nyata. False positive: alarm palsu. Benign: aktivitas nyata tapi diizinkan.') },
  { term: 'Triage', text: g('The first check of an alert to decide if it is real and how urgent.', 'Pemeriksaan awal alert untuk menentukan apakah nyata dan seberapa mendesak.') },
  { term: 'MITRE ATT&CK', text: g('A public catalogue of attacker techniques (for example "phishing", "credential dumping"), used to measure coverage.', 'Katalog publik teknik penyerang (misalnya "phishing", "credential dumping"), dipakai untuk mengukur cakupan.') },
  { term: 'Threat intelligence', text: g('Information about attackers, their campaigns and their indicators.', 'Informasi tentang penyerang, kampanyenya, dan indikatornya.') },
  { term: 'IOC', text: g('Indicator of compromise: an IP address, domain, URL or file hash linked to an attack.', 'Indicator of compromise: alamat IP, domain, URL, atau hash file yang terkait serangan.') },
  { term: 'CVE / KEV', text: g('CVE: the public id of a software vulnerability. KEV: the CISA list of vulnerabilities known to be exploited.', 'CVE: id publik sebuah kerentanan software. KEV: daftar CISA kerentanan yang diketahui sedang dieksploitasi.') },
  { term: 'Threat hunting', text: g('Searching the logs on purpose for attacks the rules may have missed.', 'Sengaja mencari di log serangan yang mungkin terlewat oleh rule.') },
  { term: 'Threat modelling', text: g('Working out who is likely to attack an organisation and how.', 'Memetakan siapa yang mungkin menyerang sebuah organisasi dan bagaimana caranya.') },
  { term: 'BAS (breach & attack simulation)', text: g('Running safe, controlled attack steps to check that detection works.', 'Menjalankan langkah serangan yang aman dan terkendali untuk memastikan deteksi bekerja.') },
  { term: 'EDR', text: g('Endpoint Detection and Response: security agent on laptops and servers.', 'Endpoint Detection and Response: agent keamanan di laptop dan server.') },
  { term: 'MDR', text: g('Managed Detection and Response: a managed EDR service.', 'Managed Detection and Response: layanan EDR yang dikelola.') },
  { term: 'SLA', text: g('Service level agreement: the agreed target, here for response times and log availability.', 'Service level agreement: target yang disepakati, di sini untuk waktu respons dan ketersediaan log.') },
  { term: 'MTTD / MTTA / MTTR', text: g('Mean time to detect / acknowledge / respond (remediate): average times of the response stages.', 'Mean time to detect / acknowledge / respond (remediate): rata-rata waktu tiap tahap respons.') },
  { term: 'Jira / JQL', text: g('Jira holds the incident tickets. JQL is its search language.', 'Jira menyimpan tiket insiden. JQL adalah bahasa pencariannya.') },
  { term: 'MCP', text: g('Model Context Protocol: a standard way for AI to use tools, used here to read SecOps and to let approved AI apps read AgenticSOC.', 'Model Context Protocol: cara standar AI memakai tools, di sini untuk membaca SecOps dan agar aplikasi AI yang disetujui bisa membaca AgenticSOC.') },
  { term: 'Service account', text: g('A non-human account with a key that AgenticSOC uses to read Google SecOps. Give it read-only roles.', 'Akun non-manusia dengan key yang dipakai AgenticSOC untuk membaca Google SecOps. Beri role read-only saja.') },
  { term: '2FA', text: g('Two-factor authentication: password plus a code from a phone app.', 'Autentikasi dua faktor: password ditambah kode dari aplikasi di ponsel.') }
];

export const FAQ: { q: IGuideText; a: IGuideText }[] = [
  {
    q: g('Can AgenticSOC change or break our systems?', 'Apakah AgenticSOC bisa mengubah atau merusak sistem kami?'),
    a: g(
      'No. It reads Google SecOps and Jira. The one change it can make is turning a detection rule on or off in SecOps, by someone with that permission. It never touches firewalls, collectors, endpoints or accounts. Detection Validation tests are run by a person on a test machine, not by AgenticSOC.',
      'Tidak. AgenticSOC membaca Google SecOps dan Jira. Satu-satunya perubahan yang bisa dilakukan adalah menyalakan atau mematikan rule deteksi di SecOps, oleh orang yang punya izin. AgenticSOC tidak pernah menyentuh firewall, collector, endpoint, atau akun. Test Detection Validation dijalankan oleh manusia di mesin test, bukan oleh AgenticSOC.'
    )
  },
  {
    q: g('Is our data sent to an AI company?', 'Apakah data kami dikirim ke perusahaan AI?'),
    a: g(
      'Only what a task needs, to the AI provider your organisation configured: for example the alert and related events when triaging, or only counts and scores for Log Health. MISP intelligence and AbuseIPDB results are not sent to the AI chat. Each alert triage result keeps a copy of exactly what was sent.',
      'Hanya yang dibutuhkan suatu tugas, ke penyedia AI yang dikonfigurasi organisasi Anda: misalnya alert dan event terkait saat triage, atau hanya angka dan skor untuk Log Health. Intelijen MISP dan hasil AbuseIPDB tidak dikirim ke AI chat. Setiap hasil triage alert menyimpan salinan persis data yang dikirim.'
    )
  },
  {
    q: g('Does the AI decide whether something is an attack?', 'Apakah AI yang memutuskan sesuatu itu serangan?'),
    a: g(
      'No. The AI suggests a verdict with its reasons; an analyst decides. SOC Metrics shows how often the AI and the analyst agree, so you can judge how much to trust it.',
      'Tidak. AI menyarankan verdict beserta alasannya; analis yang memutuskan. SOC Metrics menunjukkan seberapa sering AI dan analis sepakat, sehingga Anda bisa menilai seberapa jauh AI dapat dipercaya.'
    )
  },
  {
    q: g('Why does a number look empty or "-"?', 'Kenapa angka terlihat kosong atau "-"?'),
    a: g(
      'The data behind it is not there yet: for example no incidents in the period, Jira not connected, no Google SecOps access for that client, or no analysis has been run. Each page says what it needs.',
      'Data di baliknya belum ada: misalnya tidak ada insiden di periode itu, Jira belum terhubung, client belum punya akses Google SecOps, atau analisis belum dijalankan. Setiap halaman menyebutkan apa yang dibutuhkan.'
    )
  },
  {
    q: g('A log source shows as down. What should we do?', 'Log source terlihat mati. Apa yang harus dilakukan?'),
    a: g(
      'Check the device or agent (powered on, network, collector running). If the quiet period is expected (maintenance, decommissioned), ask the SOC to snooze it or mark it not monitored so it does not count against the SLA.',
      'Cek perangkat atau agent-nya (menyala, jaringan, collector berjalan). Jika memang diharapkan sepi (maintenance, sudah tidak dipakai), minta SOC untuk menunda (snooze) atau menandainya tidak dipantau agar tidak mengurangi SLA.'
    )
  },
  {
    q: g('Will filtering logs make us blind?', 'Apakah filtering log membuat kami buta?'),
    a: g(
      'The recommendations never include events a detection rule reads, security-relevant events (logins, permission changes, processes and others) or log types you mark "keep in full" for compliance. Still, each proposal is reviewed by people, tested and applied at the collector by your team.',
      'Rekomendasi tidak pernah mencakup event yang dibaca rule deteksi, event yang relevan untuk keamanan (login, perubahan permission, proses, dan lainnya), atau log type yang Anda tandai "simpan penuh" untuk compliance. Meski begitu, setiap usulan ditinjau manusia, dites, dan diterapkan di collector oleh tim Anda.'
    )
  },
  {
    q: g('What is the difference between Ticket Checking and All Tickets?', 'Apa beda Ticket Checking dan Semua Tiket?'),
    a: g(
      'All Tickets lists every Jira ticket, live from Jira, and needs only the Jira connection. Ticket Checking is a quality check that starts from SOAR cases: it compares each case with its Jira ticket and checks that the client email was sent, so it needs the SOAR connection too.',
      'Semua Tiket menampilkan setiap tiket Jira langsung dari Jira dan hanya butuh koneksi Jira. Ticket Checking adalah pengecekan kualitas yang berangkat dari case SOAR: membandingkan setiap case dengan tiket Jira-nya dan mengecek email ke client sudah terkirim, sehingga butuh koneksi SOAR juga.'
    )
  },
  {
    q: g('Who can see our client data?', 'Siapa yang bisa melihat data client kami?'),
    a: g(
      'Only people with an AgenticSOC account and the permission for a menu. Permissions are given per menu, not per client, so give access only to the SOC team members who need it. Admin > Audit Log records who changed what.',
      'Hanya orang yang punya akun AgenticSOC dan izin untuk menu tersebut. Izin diberikan per menu, bukan per client, jadi berikan akses hanya ke anggota tim SOC yang membutuhkannya. Admin > Audit Log mencatat siapa mengubah apa.'
    )
  },
  {
    q: g('How can I try AgenticSOC without touching real data?', 'Bagaimana mencoba AgenticSOC tanpa menyentuh data asli?'),
    a: g(
      'Use Other > Demo Environment: a full copy with two made-up clients. A yellow bar shows you are in the demo; Exit demo brings you back.',
      'Gunakan Other > Demo Environment: salinan lengkap dengan dua client fiktif. Bar kuning menandakan Anda di demo; Exit demo untuk kembali.'
    )
  },
  {
    q: g('I cannot see a menu described here.', 'Saya tidak melihat menu yang dijelaskan di sini.'),
    a: g(
      'Your account does not have its ".view" permission. Ask an administrator (Admin > User & Permission).',
      'Akun Anda belum punya izin ".view" untuk menu itu. Minta ke administrator (Admin > User & Permission).'
    )
  }
];
