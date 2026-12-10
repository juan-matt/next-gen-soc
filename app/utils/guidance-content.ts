// Content of the Guidance page: how to use each AgenticSOC menu, in English and
// Indonesian. Plain text; **bold** is rendered by the page.

export interface IGuideText {
  en: string;
  id: string;
}

export interface IGuideItem {
  key: string;
  title: IGuideText;
  path?: string;
  purpose: IGuideText;
  steps: IGuideText[];
  tips?: IGuideText[];
}

export interface IGuideGroup {
  key: string;
  title: IGuideText;
  intro?: IGuideText;
  items: IGuideItem[];
}

const g = (en: string, id: string): IGuideText => ({ en, id });

export const GETTING_STARTED: { title: IGuideText; text: IGuideText; path: string }[] = [
  {
    title: g('Add the client', 'Tambahkan client'),
    text: g(
      'Manage > Customer: code, name, emails, Google SecOps customer ID, region and project, Jira organization.',
      'Manage > Customer: kode, nama, email, Google SecOps customer ID, region dan project, organisasi Jira.'
    ),
    path: '/demc/manage/customer'
  },
  {
    title: g('Describe its log sources', 'Isi log source-nya'),
    text: g(
      'Manage > Log Type and Asset: which logs the client sends. Coverage, threat hunting and the ingestion SLA use this.',
      'Manage > Log Type dan Asset: log apa saja yang dikirim client. Dipakai oleh Coverage, threat hunting dan SLA ingestion.'
    ),
    path: '/demc/manage/log-type'
  },
  {
    title: g('Set up AI', 'Atur AI'),
    text: g(
      'Admin > AI Provider: add a model and make it the default, then add the Google SecOps connection per client (read-only service account).',
      'Admin > AI Provider: tambahkan model dan jadikan default, lalu tambahkan koneksi Google SecOps per client (service account read-only).'
    ),
    path: '/demc/admin/ai-provider'
  },
  {
    title: g('Connect the tools', 'Hubungkan tools'),
    text: g(
      'Admin > Integrations: email sender, Jira, web search, AbuseIPDB, abuse.ch, detections.ai and MISP. Keys are stored encrypted and never sent back to the browser.',
      'Admin > Integrations: pengirim email, Jira, web search, AbuseIPDB, abuse.ch, detections.ai dan MISP. Key disimpan terenkripsi dan tidak pernah dikirim balik ke browser.'
    ),
    path: '/demc/admin/integrations'
  },
  {
    title: g('Turn on SOC Metrics', 'Aktifkan SOC Metrics'),
    text: g(
      'SOC Metrics > Settings: switch on Jira and/or Google SecOps, map the Jira fields and set the SLA targets per priority.',
      'SOC Metrics > Settings: aktifkan Jira dan/atau Google SecOps, mapping field Jira, dan atur target SLA per prioritas.'
    ),
    path: '/demc/soc-metrics'
  },
  {
    title: g('Create API keys', 'Buat API key'),
    text: g(
      'Admin > API Access: one key per system (SOAR playbook, Grafana). Give each key only the scopes it needs.',
      'Admin > API Access: satu key per sistem (playbook SOAR, Grafana). Beri setiap key hanya scope yang dibutuhkan.'
    ),
    path: '/demc/admin/api-access'
  },
  {
    title: g('Give people access', 'Beri akses ke user'),
    text: g(
      'Admin > User & Permission: create users, then use Change Permission. ".view" lets a user see a menu, ".manage" lets them change it.',
      'Admin > User & Permission: buat user, lalu pakai Change Permission. ".view" untuk melihat menu, ".manage" untuk mengubah.'
    ),
    path: '/demc/admin/user-permission'
  },
  {
    title: g('Secure the accounts', 'Amankan akun'),
    text: g(
      'Turn on 2FA for your own account (shield icon at the top right), then Admin > Security: require 2FA for everyone with a grace period.',
      'Aktifkan 2FA untuk akun Anda sendiri (ikon perisai di kanan atas), lalu Admin > Security: wajibkan 2FA untuk semua dengan masa tenggang.'
    ),
    path: '/demc/admin/security'
  }
];

export const GUIDE: IGuideGroup[] = [
  {
    key: 'home',
    title: g('Home and SOC Metrics', 'Beranda dan SOC Metrics'),
    items: [
      {
        key: 'home',
        title: g('Home', 'Beranda'),
        path: '/demc',
        purpose: g(
          'A summary of the whole SOC: open tickets, log sources down, rules waiting for deployment, latest threat intel and hunts.',
          'Ringkasan seluruh SOC: tiket terbuka, log source yang mati, rule yang menunggu deploy, threat intel dan hunt terbaru.'
        ),
        steps: [g('Click any card to open the page behind it.', 'Klik kartu mana pun untuk membuka halaman detailnya.')]
      },
      {
        key: 'soc-metrics',
        title: g('SOC Metrics', 'SOC Metrics'),
        path: '/demc/soc-metrics',
        purpose: g(
          'How fast and how well the SOC responds: time to detect, acknowledge, notify, contain, remediate and close, SLA attainment, false-positive rate and AI triage results.',
          'Seberapa cepat dan baik SOC merespons: waktu detect, acknowledge, notify, contain, remediate dan close, pencapaian SLA, false-positive rate, dan hasil AI triage.'
        ),
        steps: [
          g('Pick the period, client and source at the top.', 'Pilih periode, client dan sumber data di bagian atas.'),
          g(
            '**Overview**: health score, response pipeline (pick a priority to see its SLA target), when incidents arrive, open backlog by age and the latest SLA breaches.',
            '**Overview**: health score, response pipeline (pilih prioritas untuk melihat target SLA-nya), kapan insiden datang, backlog terbuka per umur, dan SLA breach terakhir.'
          ),
          g(
            '**Response & SLA**: trends, the scorecard per priority and per client.',
            '**Response & SLA**: tren, scorecard per prioritas dan per client.'
          ),
          g(
            '**Detection quality**: use cases, the noisiest rules (tuning candidates), log sources, ATT&CK tactics and coverage.',
            '**Detection quality**: use case, rule paling berisik (kandidat tuning), log source, taktik ATT&CK dan coverage.'
          ),
          g(
            '**Team & AI**: workload per analyst and how often the AI triage verdict agrees with the analyst.',
            '**Team & AI**: beban kerja per analis dan seberapa sering verdict AI triage sama dengan verdict analis.'
          ),
          g('**Incidents**: the list behind every figure, with links to Jira or SecOps.', '**Incidents**: daftar insiden di balik setiap angka, dengan link ke Jira atau SecOps.')
        ],
        tips: [
          g(
            'The health score mixes SLA (40), precision = 100 - FP rate (20), telemetry (20) and coverage (20). Parts with no data are left out.',
            'Health score menggabungkan SLA (40), presisi = 100 - FP rate (20), telemetry (20) dan coverage (20). Bagian tanpa data tidak dihitung.'
          ),
          g(
            'Incidents can also be sent from other systems with POST /api/v1/incidents (Admin > API Access).',
            'Insiden juga bisa dikirim dari sistem lain lewat POST /api/v1/incidents (Admin > API Access).'
          )
        ]
      }
    ]
  },
  {
    key: 'threat-intel',
    title: g('Threat Intel', 'Threat Intel'),
    items: [
      {
        key: 'ti-overview',
        title: g('Threat Intel Overview', 'Threat Intel Overview'),
        path: '/demc/threat-intel/overview',
        purpose: g(
          'News articles that mention something a client uses (keywords), with an AI summary, IOCs and hunts per article.',
          'Artikel berita yang menyebut sesuatu yang dipakai client (keyword), lengkap dengan ringkasan AI, IOC dan hunt per artikel.'
        ),
        steps: [
          g('Add keywords (vendors, products, CVEs) and link them to clients.', 'Tambahkan keyword (vendor, produk, CVE) dan hubungkan ke client.'),
          g('Open an article: Analyse with AI, review the IOCs, enrich them with MISP / AbuseIPDB.', 'Buka artikel: Analyse with AI, cek IOC, enrich dengan MISP / AbuseIPDB.'),
          g('Create a hunt from the article for a client.', 'Buat hunt dari artikel untuk client tertentu.')
        ]
      },
      {
        key: 'ti-feeds',
        title: g('Threat Feeds', 'Threat Feeds'),
        path: '/demc/threat-intel/feeds',
        purpose: g(
          'Public threat lists AgenticSOC downloads on a schedule: CISA KEV (exploited CVEs), botnet C2 servers, malicious IP addresses, and phishing / malware URLs (OpenPhish, URLhaus, ThreatFox).',
          'Daftar ancaman publik yang diunduh AgenticSOC secara terjadwal: CISA KEV (CVE yang sedang dieksploitasi), server C2 botnet, IP berbahaya, dan URL phishing / malware (OpenPhish, URLhaus, ThreatFox).'
        ),
        steps: [
          g('Pick a tab, then filter by source, search or "Ransomware only" for CVEs.', 'Pilih tab, lalu filter per sumber, cari, atau "Ransomware only" untuk CVE.'),
          g('Sync now (threat-feed.manage) downloads the latest lists at once.', 'Sync now (threat-feed.manage) langsung mengunduh daftar terbaru.')
        ],
        tips: [
          g(
            'Only downloads: nothing AgenticSOC checks is sent to the feeds. URLhaus and ThreatFox need the abuse.ch key in Admin > Integrations.',
            'Hanya mengunduh: nilai yang dicek AgenticSOC tidak dikirim ke feed. URLhaus dan ThreatFox butuh key abuse.ch di Admin > Integrations.'
          )
        ]
      },
      {
        key: 'ti-hunting',
        title: g('Threat Hunting', 'Threat Hunting'),
        path: '/demc/threat-intel/hunting',
        purpose: g(
          'IOC and hypothesis hunts with queries for Google SecOps (UDM) and Microsoft Sentinel (KQL), and a log of every run.',
          'Hunt berbasis IOC dan hipotesis dengan query untuk Google SecOps (UDM) dan Microsoft Sentinel (KQL), plus log setiap run.'
        ),
        steps: [
          g('Open a hunt and let AI write or fix the queries.', 'Buka hunt dan biarkan AI menulis atau memperbaiki query.'),
          g(
            'Run it on Google SecOps directly (needs the SecOps MCP connection), or run it yourself and record the result.',
            'Jalankan langsung ke Google SecOps (butuh koneksi SecOps MCP), atau jalankan sendiri lalu catat hasilnya.'
          ),
          g('Hits become findings; they show on Home and in SOC Metrics.', 'Hasil hit menjadi temuan; tampil di Beranda dan SOC Metrics.')
        ]
      },
      {
        key: 'ti-modelling',
        title: g('Threat Modelling', 'Threat Modelling'),
        path: '/demc/threat-intel/modelling',
        purpose: g(
          'A threat profile for a company: likely actors, techniques, and the gaps against the client\'s logs and rules.',
          'Threat profile untuk sebuah perusahaan: aktor yang mungkin menyerang, teknik, dan gap terhadap log serta rule client.'
        ),
        steps: [
          g('Fill in company, website, sector and countries; attach documents if you have them.', 'Isi perusahaan, website, sektor dan negara; lampirkan dokumen jika ada.'),
          g('Choose whether to search the web and compare with the client\'s logs.', 'Pilih apakah mencari di web dan membandingkan dengan log client.'),
          g('Open the result: threats, heatmap overlay, and rule drafts for the gaps.', 'Buka hasilnya: ancaman, heatmap overlay, dan draft rule untuk gap.')
        ],
        tips: [
          g(
            'Only company name, website, sector and countries are sent to web search. MISP data is not sent to the AI.',
            'Ke web search hanya dikirim nama perusahaan, website, sektor dan negara. Data MISP tidak dikirim ke AI.'
          )
        ]
      },
      {
        key: 'ti-secops',
        title: g('SecOps Cases & Alerts', 'SecOps Cases & Alerts'),
        path: '/demc/threat-intel/secops',
        purpose: g(
          'Read a client\'s Google SecOps cases and alerts, run UDM searches, and triage with AI using the SOAR investigation prompt.',
          'Membaca case dan alert Google SecOps milik client, menjalankan UDM search, dan triage dengan AI memakai prompt investigasi SOAR.'
        ),
        steps: [
          g('Pick the client. Cases, Alerts and UDM Search need its Google SecOps MCP connection.', 'Pilih client. Cases, Alerts dan UDM Search butuh koneksi Google SecOps MCP client tersebut.'),
          g('Open a case or alert and click Analyse with AI.', 'Buka case atau alert lalu klik Analyse with AI.'),
          g(
            '**AI analyses**: every triage result (manual or from the playbook): verdict, activities, timeline, Jira text, report and the exact data sent to the AI.',
            '**AI analyses**: semua hasil triage (manual atau dari playbook): verdict, aktivitas, timeline, teks Jira, report, dan data persis yang dikirim ke AI.'
          ),
          g(
            '**Playbook**: edit the triage prompt and window, and copy the SOAR IDE script that sends cases to AgenticSOC.',
            '**Playbook**: ubah prompt dan window triage, dan salin script SOAR IDE yang mengirim case ke AgenticSOC.'
          )
        ],
        tips: [
          g(
            'AgenticSOC only reads from SecOps. The playbook itself posts the verdict back to the case.',
            'AgenticSOC hanya membaca dari SecOps. Playbook sendiri yang menulis verdict kembali ke case.'
          ),
          g('The AI uses only the case data, logs and enrichment AgenticSOC collected; it does not invent data.', 'AI hanya memakai data case, log dan enrichment yang dikumpulkan AgenticSOC; tidak mengarang data.')
        ]
      }
    ]
  },
  {
    key: 'use-case',
    title: g('Use Case', 'Use Case'),
    items: [
      {
        key: 'detection',
        title: g('Detection', 'Detection'),
        path: '/demc/use-case/detection',
        purpose: g(
          'The library of detection rules: techniques, severity, tools and the clients each rule is deployed to.',
          'Library rule deteksi: teknik, severity, tools, dan client tempat setiap rule di-deploy.'
        ),
        steps: [
          g('Add or edit a rule and map it to ATT&CK techniques.', 'Tambah atau ubah rule dan petakan ke teknik ATT&CK.'),
          g('Provision it to clients; sync with Google SecOps to see what is live.', 'Provision ke client; sync dengan Google SecOps untuk melihat yang sudah live.'),
          g(
            '**Import from SecOps**: choose a client, click Google SecOps Sync, then Import from SecOps. AgenticSOC lists the rules running in the client\'s SecOps that are not in the library yet, with severity, ATT&CK techniques and kill chain category read from the rule meta. Tick the rules and import; rules already in AgenticSOC are skipped.',
            '**Impor dari SecOps**: pilih client, klik Google SecOps Sync, lalu Impor dari SecOps. AgenticSOC menampilkan rule yang berjalan di SecOps client tetapi belum ada di library, beserta severity, teknik ATT&CK dan kategori kill chain dari meta rule. Centang rule lalu impor; rule yang sudah ada dilewati.'
          ),
          g(
            '**Live / alerting**: the switches on a client rule turn the rule on or off in Google SecOps. This is the only change AgenticSOC can make in SecOps.',
            '**Live / alerting**: switch pada rule client menyalakan atau mematikan rule di Google SecOps. Hanya ini perubahan yang bisa dilakukan AgenticSOC di SecOps.'
          ),
          g(
            '**Weekly deployment** (Google SecOps Sync page): the Thursday 00:00 WIB job that deploys rules waiting for deployment. Off by default.',
            '**Deployment mingguan** (halaman Google SecOps Sync): job Kamis 00:00 WIB yang men-deploy rule yang menunggu deployment. Default mati.'
          ),
          g(
            '**GitHub Sync**: writes the rules to the repository set in Admin > Integrations > GitHub Sync (private repositories only).',
            '**GitHub Sync**: menulis rule ke repository yang diatur di Admin > Integrations > GitHub Sync (hanya repository private).'
          )
        ],
        tips: [
          g(
            'Google SecOps is read-only for AgenticSOC: creating, editing, deploying, archiving or deleting rules is blocked, also for the weekly job. Make those changes in Google SecOps, then sync. Only live / alerting can be switched from here.',
            'Google SecOps bersifat read-only untuk AgenticSOC: membuat, mengubah, men-deploy, mengarsipkan atau menghapus rule diblokir, termasuk job mingguan. Lakukan perubahan itu di Google SecOps lalu sync. Hanya live / alerting yang bisa diubah dari sini.'
          ),
          g(
            'For extra safety give the client\'s service account only the roles it needs in GCP (read, plus rule deployment if live / alerting switching is wanted).',
            'Untuk keamanan tambahan, beri service account client hanya role yang dibutuhkan di GCP (baca, ditambah rule deployment jika ingin mengubah live / alerting).'
          )
        ]
      },
      {
        key: 'coverage',
        title: g('Coverage', 'Coverage'),
        path: '/demc/use-case/coverage',
        purpose: g(
          'ATT&CK coverage per client: which techniques are covered by live rules and the logs they need.',
          'Coverage ATT&CK per client: teknik mana yang sudah ditutup rule live dan log apa yang dibutuhkan.'
        ),
        steps: [
          g('Pick a client to see the matrix; export it for reports.', 'Pilih client untuk melihat matrix; export untuk laporan.'),
          g('Overlay a threat model to see which threats are not covered yet.', 'Overlay threat model untuk melihat ancaman yang belum tertutup.')
        ]
      },
      {
        key: 'drafts',
        title: g('Rule Drafts', 'Rule Drafts'),
        path: '/demc/use-case/draft',
        purpose: g(
          'AI-written rule drafts (YARA-L / KQL) for gaps, checked for syntax before anyone deploys them.',
          'Draft rule tulisan AI (YARA-L / KQL) untuk gap, dicek sintaksnya sebelum di-deploy.'
        ),
        steps: [
          g(
            'Create a draft from a gap (Threat Modelling, Coverage) or by hand: name, MITRE techniques, client and language.',
            'Buat draft dari gap (Threat Modelling, Coverage) atau manual: nama, teknik MITRE, client dan bahasa.'
          ),
          g(
            'If detections.ai is connected, AgenticSOC first looks for a published rule for the same behaviour (same language, or Sigma). The AI starts from it and adapts it to the client; the draft shows "Built from a detections.ai rule" with a link.',
            'Jika detections.ai terhubung, AgenticSOC lebih dulu mencari rule yang sudah ada untuk perilaku yang sama (bahasa yang sama, atau Sigma). AI memakainya sebagai baseline lalu menyesuaikan ke client; draft menampilkan "Dibuat dari rule detections.ai" beserta link-nya.'
          ),
          g('Review the draft, verify it, then promote it to a Detection rule.', 'Review draft, verifikasi, lalu promosikan menjadi rule Detection.')
        ],
        tips: [
          g(
            'Only the rule name and MITRE technique ids are sent to detections.ai, never client data. Connect it in Admin > Integrations.',
            'Ke detections.ai hanya dikirim nama rule dan ID teknik MITRE, tidak pernah data client. Hubungkan di Admin > Integrations.'
          )
        ]
      },
      {
        key: 'detection-validation',
        title: g('Detection Validation', 'Detection Validation'),
        path: '/demc/use-case/validation',
        purpose: g(
          'Breach & attack simulation, phase 1: prove that the rules of a client really raise alerts, using Atomic Red Team tests that an analyst runs by hand.',
          'Breach & attack simulation tahap 1: buktikan rule client benar-benar memunculkan alert, memakai test Atomic Red Team yang dijalankan analis secara manual.'
        ),
        steps: [
          g(
            'New run: choose the client, platform, test target and alert window. Platforms: Windows, Linux, macOS, Cloud IaaS (AWS, Azure, GCP), Entra ID, Microsoft 365, Google Workspace and Containers / Kubernetes. The list shows the ATT&CK techniques with Atomic tests, how many client rules cover each and its last result.',
            'Run baru: pilih client, platform, target test dan jendela alert. Platform: Windows, Linux, macOS, Cloud IaaS (AWS, Azure, GCP), Entra ID, Microsoft 365, Google Workspace dan Containers / Kubernetes. Daftar menampilkan teknik ATT&CK yang punya Atomic test, jumlah rule client yang meng-cover, dan hasil terakhirnya.'
          ),
          g(
            '**Network**: the Network filter shows endpoint tests that make network traffic (C2, exfiltration, tool download, scanning), to check firewall, proxy, DNS and NDR rules. **EDR**: endpoint tests on a host with the EDR agent also check the EDR alerts that reach SecOps.',
            '**Network**: filter Network menampilkan test endpoint yang membuat trafik jaringan (C2, exfiltrasi, download tool, scanning), untuk mengecek rule firewall, proxy, DNS dan NDR. **EDR**: test endpoint di host yang ada agent EDR-nya sekaligus mengecek alert EDR yang masuk ke SecOps.'
          ),
          g(
            'Choose tests per technique, read the warnings (admin rights, downloads, credentials), confirm you are authorized, and create the run.',
            'Pilih test per teknik, baca peringatannya (hak admin, unduhan, kredensial), konfirmasi bahwa Anda punya izin, lalu buat run.'
          ),
          g(
            'Run each command on the test host, press "Mark executed now", then run the cleanup command.',
            'Jalankan tiap perintah di host test, tekan "Tandai sudah dijalankan sekarang", lalu jalankan perintah cleanup.'
          ),
          g(
            'After 5 to 15 minutes press "Verify in SecOps". Each test becomes **Validated** (an expected rule fired), **Detected (other rule)**, **Missed** (rules exist, nothing fired) or **Gap** (no rule).',
            'Setelah 5 sampai 15 menit tekan "Verifikasi di SecOps". Tiap test menjadi **Validated** (rule yang diharapkan muncul), **Terdeteksi (rule lain)**, **Missed** (ada rule, tidak ada alert) atau **Gap** (tidak ada rule).'
          ),
          g(
            'For Missed or Gap, "Draft a rule" opens Rule Drafts with the technique and the command. Deploy the rule and run the test again.',
            'Untuk Missed atau Gap, "Draft rule" membuka Rule Drafts berisi teknik dan perintahnya. Deploy rule-nya lalu jalankan test lagi.'
          )
        ],
        tips: [
          g(
            'AgenticSOC never runs anything on a host and only reads SecOps alerts. Techniques that destroy data or stop systems (the Impact tactic) are blocked.',
            'AgenticSOC tidak pernah menjalankan apa pun di host dan hanya membaca alert SecOps. Teknik yang merusak data atau mematikan sistem (taktik Impact) diblokir.'
          ),
          g(
            'Cloud and SaaS tests change the tenant (users, keys, roles, settings): use a test tenant or account whose logs reach SecOps, never the client\'s production, and always run the cleanup. Creating such a run needs an extra confirmation.',
            'Test cloud dan SaaS mengubah tenant (user, key, role, setting): pakai tenant atau akun test yang log-nya masuk ke SecOps, jangan production client, dan selalu jalankan cleanup. Membuat run seperti ini butuh konfirmasi tambahan.'
          ),
          g(
            'Tell the SOC team before a run so the alerts are not escalated to the client as real incidents.',
            'Beri tahu tim SOC sebelum run agar alert-nya tidak dieskalasi ke client sebagai insiden nyata.'
          ),
          g(
            'Without a Google SecOps MCP connection, use "Set result by hand" with a short reason.',
            'Tanpa koneksi Google SecOps MCP, pakai "Isi hasil manual" dengan alasan singkat.'
          )
        ]
      }
    ]
  },
  {
    key: 'log-health',
    title: g('Log Health', 'Log Health'),
    items: [
      {
        key: 'log-quality',
        title: g('Log Data Quality', 'Kualitas Data Log'),
        path: '/demc/log-health/quality',
        purpose: g(
          'Checks whether the logs a client sends are good enough for detection: volume and gaps, ingestion delay, events the parser does not recognise, and the UDM fields each log type should fill. A score from 0 to 100 per log type.',
          'Mengecek apakah log yang dikirim client cukup baik untuk deteksi: volume dan gap, delay ingestion, event yang tidak dikenali parser, dan field UDM yang seharusnya terisi per log type. Skor 0 sampai 100 per log type.'
        ),
        steps: [
          g('Choose the client and click **Run analysis**. It reads Google SecOps for a few minutes (default 30 days, trend of the last 7).', 'Pilih client lalu klik **Jalankan analisis**. Membaca Google SecOps selama beberapa menit (default 30 hari, tren 7 hari terakhir).'),
          g('Read the tiles (log types, average score, issues, filtering candidates) and the table, lowest score first.', 'Baca kotak ringkasan (log type, skor rata-rata, masalah, kandidat filtering) dan tabelnya, mulai dari skor terendah.'),
          g('Click a log type: events per day, delay, issues, field coverage and the rules that read it.', 'Klik sebuah log type: event per hari, delay, masalah, kelengkapan field, dan rule yang membacanya.'),
          g('**Expected fields**: adjust the fields a log type should fill (for custom parsers such as HUAWEI_FIREWALL).', '**Field yang diharapkan**: sesuaikan field yang seharusnya diisi sebuah log type (untuk parser custom seperti HUAWEI_FIREWALL).'),
          g('**Settings** per client: collector, delay target, period, retention, log types to keep in full.', '**Pengaturan** per client: collector, target delay, periode, retensi, log type yang disimpan penuh.'),
          g('**Ask the AI** for a short assessment and the priorities to fix.', '**Tanya AI** untuk penilaian singkat dan prioritas perbaikan.')
        ],
        tips: [
          g(
            'Read-only: only aggregate searches run in SecOps, and only counts and scores go to the AI, never raw logs. Volume in GB needs the Monitoring Viewer role on the SecOps project; without it volume is shown in events.',
            'Read-only: hanya search agregat yang dijalankan di SecOps, dan hanya angka serta skor yang dikirim ke AI, tidak pernah raw log. Volume dalam GB butuh role Monitoring Viewer di project SecOps; tanpa itu volume ditampilkan dalam jumlah event.'
          )
        ]
      },
      {
        key: 'log-filtering',
        title: g('Log Filtering', 'Filtering Log'),
        path: '/demc/log-health/filtering',
        purpose: g(
          'Which logs could be dropped, sampled or aggregated at the collector to cut noise and cost without blinding detection, with the estimated saving.',
          'Log mana yang bisa di-drop, disampel, atau diagregasi di collector untuk mengurangi noise dan biaya tanpa membutakan deteksi, beserta perkiraan penghematannya.'
        ),
        steps: [
          g('Choose the client; the list comes from its latest Log Data Quality analysis.', 'Pilih client; daftarnya berasal dari analisis Kualitas Data Log terakhir.'),
          g('Read each candidate: share of events, saving, risk and why.', 'Baca setiap kandidat: porsi event, penghematan, risiko, dan alasannya.'),
          g('Open the **snippet** for BindPlane or Cribl as a starting point for your collector team.', 'Buka **snippet** untuk BindPlane atau Cribl sebagai titik awal bagi tim collector.'),
          g('**Accept** or **Reject** (with a note) to record the decision.', '**Terima** atau **Tolak** (dengan catatan) untuk mencatat keputusan.')
        ],
        tips: [
          g(
            'Never proposed: events a rule reads, security-relevant events, unparsed events and log types kept in full. Accepting only records the decision; your team changes the collector after testing.',
            'Tidak pernah diusulkan: event yang dibaca rule, event yang relevan untuk keamanan, event yang tidak ter-parse, dan log type yang disimpan penuh. Menerima hanya mencatat keputusan; tim Anda yang mengubah collector setelah diuji.'
          )
        ]
      },
      {
        key: 'log-scoring',
        title: g('Scoring Settings', 'Pengaturan Skor'),
        path: '/demc/log-health/scoring',
        purpose: g(
          'How the Log Health score is calculated, and the global thresholds and penalties behind it.',
          'Cara skor Log Health dihitung, serta ambang dan pengurangan poin global di baliknya.'
        ),
        steps: [
          g('Read the explanation and the summary table of every check.', 'Baca penjelasan dan tabel ringkas semua pemeriksaan.'),
          g('Use **Try it** to see the score of an example log type.', 'Gunakan **Coba** untuk melihat skor contoh log type.'),
          g('Change values (log-scoring.manage), then Save; **Reset to default** brings back the defaults.', 'Ubah nilai (log-scoring.manage), lalu Simpan; **Reset ke default** mengembalikan nilai awal.')
        ],
        tips: [
          g(
            'The defaults are a starting point, not a Google standard. Changes apply from the next analysis; finished analyses keep the values they were scored with.',
            'Nilai default adalah titik awal, bukan standar Google. Perubahan berlaku mulai analisis berikutnya; analisis yang sudah selesai tetap memakai nilai saat dinilai.'
          )
        ]
      }
    ]
  },
  {
    key: 'manage',
    title: g('Manage', 'Manage'),
    items: [
      {
        key: 'customer',
        title: g('Customer', 'Customer'),
        path: '/demc/manage/customer',
        purpose: g(
          'Clients and their settings: emails, Google SecOps (customer ID, region, project), Jira organization and data RBAC.',
          'Client beserta setting-nya: email, Google SecOps (customer ID, region, project), organisasi Jira, dan data RBAC.'
        ),
        steps: [g('Add the client first; most other pages ask for it.', 'Tambahkan client lebih dulu; hampir semua halaman lain membutuhkannya.')]
      },
      {
        key: 'tenants',
        title: g('Tenants', 'Tenants'),
        path: '/demc/manage/tenant',
        purpose: g(
          'Log ingestion health per tenant: monitored log sources, which are down now, and the ingestion SLA.',
          'Kesehatan ingestion log per tenant: log source yang dimonitor, yang sedang mati, dan SLA ingestion.'
        ),
        steps: [g('Open a tenant to see each log source and its downtime.', 'Buka tenant untuk melihat setiap log source dan downtime-nya.')]
      },
      {
        key: 'asset',
        title: g('Asset', 'Asset'),
        path: '/demc/manage/asset',
        purpose: g('Monitored hosts and log sources, with up/down status from log absence alerts.', 'Host dan log source yang dimonitor, dengan status up/down dari alert log absence.'),
        steps: [g('Snooze or mark a source as not monitored when it is expected to be quiet.', 'Snooze atau tandai tidak dimonitor jika memang sedang tidak mengirim log.')]
      },
      {
        key: 'log-type',
        title: g('Log Type', 'Log Type'),
        path: '/demc/manage/log-type',
        purpose: g('Log types, their data sources and the ATT&CK techniques they can detect.', 'Jenis log, data source-nya, dan teknik ATT&CK yang bisa dideteksi.'),
        steps: [g('Use Sync Data Quality to refresh what each client actually sends.', 'Pakai Sync Data Quality untuk memperbarui log yang benar-benar dikirim client.')]
      },
      {
        key: 'secret-key',
        title: g('Secret Key', 'Secret Key'),
        path: '/demc/manage/secret-key',
        purpose: g('Tool credentials with their expiry dates, so renewals are not missed.', 'Kredensial tools beserta tanggal kedaluwarsa, agar perpanjangan tidak terlewat.'),
        steps: [g('Add each key with its expiry and participants; AgenticSOC reminds by email before it expires.', 'Tambahkan key dengan tanggal kedaluwarsa dan participant; AgenticSOC mengingatkan lewat email sebelum habis.')]
      },
      {
        key: 'reference',
        title: g('Tool, Use Case Category, MITRE ATT&CK', 'Tool, Use Case Category, MITRE ATT&CK'),
        path: '/demc/manage/tool',
        purpose: g('Reference data used by detection rules: SIEM tools, categories and the ATT&CK matrix.', 'Data referensi untuk rule deteksi: tool SIEM, kategori, dan matrix ATT&CK.'),
        steps: [g('Usually set once; change only when a new tool or category is added.', 'Biasanya diisi sekali; diubah hanya bila ada tool atau kategori baru.')]
      }
    ]
  },
  {
    key: 'mdr',
    title: g('MDR', 'MDR'),
    items: [
      {
        key: 'mdr',
        title: g('MDR Customer and MDR Endpoint', 'MDR Customer dan MDR Endpoint'),
        path: '/demc/mdr/endpoint',
        purpose: g(
          'MDR accounts and their endpoints: agent version, last active, operational state and follow-up status.',
          'Akun MDR dan endpoint-nya: versi agent, terakhir aktif, status operasional, dan status follow-up.'
        ),
        steps: [
          g('Add the MDR customer (account ID, region, sites).', 'Tambahkan MDR customer (account ID, region, sites).'),
          g('Upload the endpoint export; flagged endpoints show what needs follow-up.', 'Upload export endpoint; endpoint yang ditandai menunjukkan yang perlu ditindaklanjuti.')
        ]
      }
    ]
  },
  {
    key: 'other',
    title: g('Other', 'Lainnya'),
    items: [
      {
        key: 'ticket',
        title: g('Ticket Checking', 'Ticket Checking'),
        path: '/demc/other/ticket-checking',
        purpose: g(
          'A quality check of ticket handling: it starts from the SOAR cases, finds the Jira ticket of each (the Jira key in the case tags), compares the two and checks that the client email was sent.',
          'Pengecekan kualitas penanganan tiket: berangkat dari case SOAR, mencari tiket Jira masing-masing (Jira key di tag case), membandingkan keduanya, dan mengecek email ke client sudah terkirim.'
        ),
        steps: [
          g('Filter by status; open a ticket to check its timeline.', 'Filter per status; buka tiket untuk cek timeline-nya.'),
          g('Sync re-checks a ticket against SOAR and Jira.', 'Sync mengecek ulang tiket terhadap SOAR dan Jira.')
        ],
        tips: [
          g(
            'It needs the SOAR connection on the server; with Jira alone the list stays empty. To see every Jira ticket use **All Tickets**.',
            'Butuh koneksi SOAR di server; dengan Jira saja daftarnya tetap kosong. Untuk melihat semua tiket Jira gunakan **Semua Tiket**.'
          )
        ]
      },
      {
        key: 'all-tickets',
        title: g('All Tickets', 'Semua Tiket'),
        path: '/demc/other/all-tickets',
        purpose: g(
          'Every Jira ticket, read live from Jira (search only). Needs only the Jira connection: no SOAR or Google SecOps.',
          'Semua tiket Jira, dibaca langsung dari Jira (hanya search). Hanya butuh koneksi Jira: tanpa SOAR atau Google SecOps.'
        ),
        steps: [
          g('Choose the period, status (Open / Done), client and search text, then Search.', 'Pilih periode, status (Open / Done), client, dan teks pencarian, lalu Search.'),
          g('Narrow the loaded list by priority (P1 Critical to P4 Low) or assignee.', 'Persempit daftar dengan prioritas (P1 Kritis sampai P4 Rendah) atau assignee.'),
          g('Click a ticket key to open it in Jira; export the table to CSV from the toolbar.', 'Klik key tiket untuk membukanya di Jira; export tabel ke CSV dari toolbar.')
        ],
        tips: [
          g(
            '**Extra JQL** adds your own Jira search condition (for example an issue type). Client and priority use the field mapping of SOC Metrics > Settings. Up to the newest 1,000 tickets per search.',
            '**JQL tambahan** menambah kondisi pencarian Jira sendiri (misalnya issue type). Client dan prioritas memakai pemetaan field di SOC Metrics > Settings. Maksimal 1.000 tiket terbaru per pencarian.'
          )
        ]
      },
      {
        key: 'broadcast',
        title: g('Broadcast', 'Broadcast'),
        path: '/demc/other/broadcast',
        purpose: g('Send one email (for example an advisory) to many client contacts.', 'Mengirim satu email (misalnya advisory) ke banyak kontak client.'),
        steps: [
          g('Write the title and body, pick customer emails, add files, preview, then send.', 'Tulis judul dan isi, pilih email customer, tambahkan file, preview, lalu kirim.')
        ],
        tips: [g('Needs the email sender to be configured on the server.', 'Butuh pengirim email yang sudah dikonfigurasi di server.')]
      },
      {
        key: 'abuseipdb',
        title: g('IP / URL / Domain / CVE check', 'Cek IP / URL / Domain / CVE'),
        path: '/demc/other/ioc-check',
        purpose: g(
          'Investigate one indicator across many sources: AbuseIPDB, MISP, AgenticSOC threat intel, threat feeds, GreyNoise, Shodan InternetDB, SANS ISC, ISP / country / ASN (ipinfo), DNS, RDAP registration, certificate transparency, and CVE details (CISA KEV, EPSS).',
          'Investigasi satu indikator dari banyak sumber: AbuseIPDB, MISP, threat intel AgenticSOC, threat feeds, GreyNoise, Shodan InternetDB, SANS ISC, ISP / negara / ASN (ipinfo), DNS, registrasi RDAP, certificate transparency, dan detail CVE (CISA KEV, EPSS).'
        ),
        steps: [
          g('Paste an IP, domain, URL or CVE (defanged values work) and choose Quick or Deep.', 'Tempel IP, domain, URL atau CVE (nilai yang di-defang juga bisa) lalu pilih Quick atau Deep.'),
          g('Read the verdict and each source; earlier checks are kept in History.', 'Baca verdict dan setiap sumber; pengecekan sebelumnya tersimpan di History.'),
          g(
            '**Global Threat Intelligence Streams**: the latest exploited CVEs, botnet C2 servers and phishing URLs. Investigate runs a deep check on one.',
            '**Global Threat Intelligence Streams**: CVE yang sedang dieksploitasi, server C2 botnet dan URL phishing terbaru. Investigate menjalankan deep check pada salah satunya.'
          )
        ],
        tips: [
          g(
            'This page is where AbuseIPDB is checked: AI Chat never queries it, to save the API quota.',
            'Di halaman inilah AbuseIPDB dicek: AI Chat tidak pernah memakainya, untuk menghemat kuota API.'
          )
        ]
      },
      {
        key: 'ai-chat',
        title: g('AI Chat', 'AI Chat'),
        path: '/demc/other/ai-chat',
        purpose: g(
          'Ask questions about AgenticSOC data and connected tools: clients, log sources and SLA, detection rules, data sources, threat intel, threat feeds, news, SecOps cases and Jira. Read-only: it cannot change anything.',
          'Bertanya tentang data AgenticSOC dan tools yang terhubung: client, log source dan SLA, rule deteksi, data source, threat intel, threat feeds, berita, case SecOps dan Jira. Read-only: tidak bisa mengubah apa pun.'
        ),
        steps: [
          g(
            'Start a chat and ask, for example, "which log sources of client X are down?", "do we have a rule for Kerberoasting?" or "what do we know about 185.220.101.1?".',
            'Mulai chat dan tanya, misalnya "log source client X mana yang mati?", "apakah ada rule untuk Kerberoasting?" atau "apa yang kita tahu tentang 185.220.101.1?".'
          )
        ],
        tips: [
          g(
            'For an IP, domain, URL or CVE the AI checks feeds, threat intel, ISP / country and news, but never AbuseIPDB (API quota) or MISP. Check AbuseIPDB yourself in the IP / URL check.',
            'Untuk IP, domain, URL atau CVE, AI mengecek feed, threat intel, ISP / negara dan berita, tapi tidak pernah AbuseIPDB (kuota API) atau MISP. Cek AbuseIPDB sendiri di halaman cek IP / URL.'
          ),
          g('You only get answers from data your permissions allow.', 'Jawaban hanya berasal dari data yang diizinkan permission Anda.')
        ]
      },
      {
        key: 'news',
        title: g('Cyber Security News', 'Cyber Security News'),
        path: '/demc/other/news',
        purpose: g('The raw news feed that Threat Intel picks articles from.', 'Feed berita mentah tempat Threat Intel memilih artikel.'),
        steps: [g('Browse or search; matched articles appear in Threat Intel Overview.', 'Jelajahi atau cari; artikel yang cocok muncul di Threat Intel Overview.')]
      },
      {
        key: 'demo',
        title: g('Demo Environment', 'Demo Environment'),
        path: '/demc/other/demo',
        purpose: g(
          'A separate copy of AgenticSOC with its own database and sample data, for demos and training: two clients (Nusantara Bank healthy, Garuda Retail with log sources down), rules, coverage, threat intel, hunts, SOC metrics and more.',
          'Salinan AgenticSOC terpisah dengan database dan sample data sendiri, untuk demo dan pelatihan: dua client (Nusantara Bank sehat, Garuda Retail dengan log source mati), rule, coverage, threat intel, hunt, SOC metrics dan lainnya.'
        ),
        steps: [
          g('Click Enter demo. A yellow DEMO ENVIRONMENT bar shows on every page while you are in it.', 'Klik Enter demo. Bar kuning DEMO ENVIRONMENT tampil di setiap halaman selama Anda di dalamnya.'),
          g('Use AgenticSOC as usual; click Exit demo to go back to the real data.', 'Pakai AgenticSOC seperti biasa; klik Exit demo untuk kembali ke data asli.')
        ],
        tips: [
          g(
            'Needs the demo.view permission. Nothing in the demo touches real clients, SecOps, Jira or MISP. The sample data is rebuilt on every deploy, so changes there are lost.',
            'Butuh permission demo.view. Tidak ada yang di demo menyentuh client asli, SecOps, Jira atau MISP. Sample data dibangun ulang setiap deploy, jadi perubahan di sana akan hilang.'
          )
        ]
      }
    ]
  },
  {
    key: 'account',
    title: g('Your account', 'Akun Anda'),
    items: [
      {
        key: 'account-security',
        title: g('Two-factor authentication (2FA)', 'Autentikasi dua faktor (2FA)'),
        path: '/demc/account/security',
        purpose: g(
          'After your password, AgenticSOC asks for a 6-digit code from an authenticator app on your phone, so a stolen password alone cannot open your account.',
          'Setelah password, AgenticSOC meminta kode 6 digit dari aplikasi authenticator di HP Anda, sehingga password yang dicuri saja tidak bisa membuka akun Anda.'
        ),
        steps: [
          g(
            'Click the shield icon at the top right (next to Logout), then Set up 2FA.',
            'Klik ikon perisai di kanan atas (di sebelah Logout), lalu Set up 2FA.'
          ),
          g(
            'Scan the QR code with Google Authenticator, Microsoft Authenticator, 1Password or Authy, and enter the 6-digit code.',
            'Scan QR code dengan Google Authenticator, Microsoft Authenticator, 1Password atau Authy, lalu masukkan kode 6 digit.'
          ),
          g(
            'Save the 10 recovery codes (copy or download). They are shown only once; each one logs you in once if you lose your phone.',
            'Simpan 10 recovery code (salin atau unduh). Kode hanya ditampilkan sekali; masing-masing bisa dipakai login sekali kalau HP hilang.'
          ),
          g(
            'From then on, log in with your password, then the code from the app (or "Use a recovery code").',
            'Setelah itu, login dengan password, lalu kode dari aplikasi (atau "Use a recovery code").'
          )
        ],
        tips: [
          g(
            'New recovery codes and Turn off need your password and a current code. Turn off is not possible when Admin > Security requires 2FA.',
            'Recovery code baru dan Turn off butuh password dan kode saat itu. Turn off tidak bisa jika Admin > Security mewajibkan 2FA.'
          ),
          g(
            'Lost your phone and your recovery codes? Ask an admin to reset your 2FA. 5 wrong codes lock the code step for 15 minutes.',
            'HP dan recovery code hilang? Minta admin mereset 2FA Anda. 5 kode salah mengunci langkah kode selama 15 menit.'
          )
        ]
      }
    ]
  },
  {
    key: 'admin',
    title: g('Admin', 'Admin'),
    items: [
      {
        key: 'users',
        title: g('User & Permission', 'User & Permission'),
        path: '/demc/admin/user-permission',
        purpose: g('Users and what they can see or change.', 'User dan apa yang bisa mereka lihat atau ubah.'),
        steps: [
          g('Create the user, then Change Permission: ".view" to see, ".manage" to change.', 'Buat user, lalu Change Permission: ".view" untuk melihat, ".manage" untuk mengubah.'),
          g(
            'The 2FA column shows who has two-factor authentication on. A user who lost their phone and recovery codes: row menu > Reset 2FA, with a reason (kept for audit). They log in with the password and set 2FA up again.',
            'Kolom 2FA menunjukkan siapa yang sudah mengaktifkan autentikasi dua faktor. User yang kehilangan HP dan recovery code: menu baris > Reset 2FA, dengan alasan (disimpan untuk audit). Mereka login dengan password lalu mengatur 2FA lagi.'
          )
        ],
        tips: [
          g(
            'Check it is really the user (call or chat them) before resetting 2FA. You cannot reset your own; use a recovery code instead.',
            'Pastikan benar-benar user tersebut (telepon atau chat) sebelum mereset 2FA. Anda tidak bisa mereset milik sendiri; pakai recovery code.'
          )
        ]
      },
      {
        key: 'security',
        title: g('Security', 'Security'),
        path: '/demc/admin/security',
        purpose: g(
          'The organisation 2FA policy, who has 2FA, and logins locked after wrong passwords.',
          'Kebijakan 2FA organisasi, siapa yang sudah punya 2FA, dan login yang terkunci karena password salah.'
        ),
        steps: [
          g(
            'Choose the policy: Off (optional), Required for admins (anyone with a .manage permission) or Required for everyone (recommended), and the grace period (0-30 days).',
            'Pilih kebijakan: Off (opsional), Wajib untuk admin (siapa pun dengan permission .manage) atau Wajib untuk semua (disarankan), dan masa tenggang (0-30 hari).'
          ),
          g(
            'During the grace period users without 2FA see a reminder. After it they can only open Account > Security until they set 2FA up.',
            'Selama masa tenggang, user tanpa 2FA melihat pengingat. Setelahnya mereka hanya bisa membuka Account > Security sampai 2FA diatur.'
          ),
          g('The user list shows each person\'s 2FA status and deadline.', 'Daftar user menunjukkan status 2FA dan batas waktu setiap orang.'),
          g(
            '**Locked logins**: 5 wrong passwords for one username, or 20 from one IP, lock it for 15 minutes. Unlock ends it early.',
            '**Locked logins**: 5 password salah untuk satu username, atau 20 dari satu IP, menguncinya selama 15 menit. Unlock mengakhirinya lebih cepat.'
          )
        ],
        tips: [
          g('Set up your own 2FA before switching the policy on.', 'Atur 2FA Anda sendiri sebelum menyalakan kebijakan.')
        ]
      },
      {
        key: 'ai-provider',
        title: g('AI Provider', 'AI Provider'),
        path: '/demc/admin/ai-provider',
        purpose: g('AI models AgenticSOC uses, and MCP connectors such as Google SecOps per client.', 'Model AI yang dipakai AgenticSOC, dan MCP connector seperti Google SecOps per client.'),
        steps: [
          g('Add a provider and set it as default; test it.', 'Tambahkan provider dan jadikan default; lakukan test.'),
          g('Google SecOps: per client, project ID, customer ID, region and a read-only service account JSON key.', 'Google SecOps: per client, project ID, customer ID, region, dan JSON key service account read-only.')
        ],
        tips: [
          g(
            'The SecOps MCP connection is used by SecOps Cases & Alerts, hunting runs and AI triage. Log Health uses it too, or the Chronicle key of the client in Manage > Customer when there is no MCP connection.',
            'Koneksi SecOps MCP dipakai SecOps Cases & Alerts, run hunting, dan AI triage. Log Health juga memakainya, atau key Chronicle client di Manage > Customer jika belum ada koneksi MCP.'
          )
        ]
      },
      {
        key: 'integrations',
        title: g('Integrations', 'Integrations'),
        path: '/demc/admin/integrations',
        purpose: g(
          'Email sender, Jira, web search, AbuseIPDB, abuse.ch (URLhaus, ThreatFox), GitHub Sync, detections.ai and MISP.',
          'Pengirim email, Jira, web search, AbuseIPDB, abuse.ch (URLhaus, ThreatFox), GitHub Sync, detections.ai dan MISP.'
        ),
        steps: [
          g('Fill in each integration and use Test before saving.', 'Isi setiap integrasi dan pakai Test sebelum menyimpan.'),
          g(
            '**detections.ai**: click Connect detections.ai and log in there (no API key). Back in AgenticSOC it shows Connected; Test lists your workspaces.',
            '**detections.ai**: klik Connect detections.ai dan login di sana (tanpa API key). Kembali ke AgenticSOC akan tampil Connected; Test menampilkan workspace Anda.'
          ),
          g(
            '**GitHub Sync**: choose GitHub.com or GitHub Enterprise (Server, or Enterprise Cloud on ghe.com), paste the repository URL, the branch and a fine-grained token with Contents: Read and write on that repository only. Test checks that the repository is private, the token can push and the branch exists.',
            '**GitHub Sync**: pilih GitHub.com atau GitHub Enterprise (Server, atau Enterprise Cloud di ghe.com), isi URL repository, branch dan fine-grained token dengan izin Contents: Read and write khusus repository itu. Test mengecek repository private, token bisa push, dan branch ada.'
          )
        ],
        tips: [
          g(
            'GitHub Sync writes client rules, so a public repository is refused. Nothing is sent to GitHub until someone clicks GitHub Sync in Use Case > Detection.',
            'GitHub Sync menulis rule client, jadi repository public ditolak. Tidak ada yang dikirim ke GitHub sampai seseorang mengklik GitHub Sync di Use Case > Detection.'
          )
        ]
      },
      {
        key: 'ai-mcp-agent',
        title: g('AI MCP & Agent', 'AI MCP & Agent'),
        path: '/demc/admin/ai-mcp-agent',
        purpose: g('Every AI feature (agent), the tools and MCP functions it can call, and their access.', 'Semua fitur AI (agent), tool dan fungsi MCP yang bisa dipanggilnya, beserta aksesnya.'),
        steps: [g('SecOps MCP server tab: choose a client to see every tool its server offers and which ones AgenticSOC uses.', 'Tab Server SecOps MCP: pilih client untuk melihat semua tool di servernya dan mana yang dipakai AgenticSOC.')]
      },
      {
        key: 'mcp-server',
        title: g('MCP Server', 'MCP Server'),
        path: '/demc/admin/mcp-server',
        purpose: g(
          'Lets AI apps such as Claude and ChatGPT use AgenticSOC as a read-only tool, with the same tools as AI Chat. Each person connects with their own AgenticSOC login and sees only what their permissions allow.',
          'Memungkinkan aplikasi AI seperti Claude dan ChatGPT memakai AgenticSOC sebagai tool read-only, dengan tool yang sama seperti AI Chat. Setiap orang terhubung dengan login AgenticSOC masing-masing dan hanya melihat yang diizinkan permission-nya.'
        ),
        steps: [
          g('Admin (mcp-server.manage): switch the server On and choose which tools are offered.', 'Admin (mcp-server.manage): nyalakan server dan pilih tool yang ditawarkan.'),
          g(
            'Claude: Settings > Connectors > Add custom connector, paste the server URL. ChatGPT: Settings > Apps & Connectors > Advanced > Developer mode > Create, paste the URL, OAuth. Claude Code: the command shown on the page.',
            'Claude: Settings > Connectors > Add custom connector, tempel URL server. ChatGPT: Settings > Apps & Connectors > Advanced > Developer mode > Create, tempel URL, OAuth. Claude Code: perintah yang ditampilkan di halaman.'
          ),
          g('The app opens an AgenticSOC page: check the app name and click Allow.', 'Aplikasi membuka halaman AgenticSOC: cek nama aplikasinya lalu klik Allow.'),
          g('Connected apps and every tool call are listed on the page; Disconnect removes access.', 'Aplikasi yang terhubung dan setiap pemanggilan tool tercatat di halaman; Disconnect mencabut akses.')
        ],
        tips: [
          g(
            'What a connected app reads is sent to that AI provider (Anthropic, OpenAI). Only connect apps your organisation allows for client data. MISP data and AbuseIPDB are never served.',
            'Data yang dibaca aplikasi yang terhubung dikirim ke penyedia AI tersebut (Anthropic, OpenAI). Hubungkan hanya aplikasi yang diizinkan organisasi untuk data client. Data MISP dan AbuseIPDB tidak pernah diberikan.'
          ),
          g('Users need the mcp-server.view permission to connect an app.', 'User butuh permission mcp-server.view untuk menghubungkan aplikasi.')
        ]
      },
      {
        key: 'api-access',
        title: g('API Access', 'API Access'),
        path: '/demc/admin/api-access',
        purpose: g('API keys for other systems: SOC metrics, incidents, assets, IOCs, and alert triage for the SOAR playbook.', 'API key untuk sistem lain: SOC metrics, insiden, aset, IOC, dan alert triage untuk playbook SOAR.'),
        steps: [
          g('Create a key, choose its scopes and optionally tie it to one client.', 'Buat key, pilih scope, dan bila perlu batasi ke satu client.'),
          g('Copy the key once; it is not shown again.', 'Salin key saat itu juga; tidak ditampilkan lagi.')
        ]
      },
      {
        key: 'audit',
        title: g('Audit Log', 'Audit Log'),
        path: '/demc/admin/audit-log',
        purpose: g('Who changed what and when.', 'Siapa mengubah apa dan kapan.'),
        steps: [g('Search and filter the entries to see each change.', 'Cari dan filter entri untuk melihat setiap perubahan.')]
      }
    ]
  }
];
