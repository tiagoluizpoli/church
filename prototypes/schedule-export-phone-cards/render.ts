// PROTOTYPE, throwaway (wayfinder #1505 on map #1101), cut from the landscape
// gallery (#1499). Renders the phone cards in the new look beside the shipped
// ones for four made-up Ministries through the pinned Typst at 144 ppi (1080
// px wide, at most 1600 px tall: what WhatsApp keeps) and writes index.html.
// Run from the repo root:
//   bun run typst:install && bun prototypes/schedule-export-phone-cards/render.ts
// then open prototypes/schedule-export-phone-cards/index.html.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
// biome-ignore lint/style/noRestrictedImports: throwaway prototype; it must feed the templates exactly what the server builds.
import { scheduleExportRenderPayload } from '../../apps/server/src/api/utils/schedule-export-render';

// busts the CDN cache: Cloudflare keeps images for hours under one URL
const STAMP = crypto.randomUUID().slice(0, 8);
const ROOT = join(import.meta.dir, '../..');
const HERE = 'prototypes/schedule-export-phone-cards';
const OUT = join(ROOT, HERE, 'out');
const TYPST = join(ROOT, '.tools/bin/typst');
const FONTS = join(ROOT, 'apps/server/typst/fonts');

// ---- fake people -----------------------------------------------------------
let seed = 7;
const rnd = () => {
  seed = (seed * 1103515245 + 12345) % 2147483648;
  return seed / 2147483648;
};
const pick = <T>(xs: T[]) => xs[Math.floor(rnd() * xs.length)] as T;
const FIRST = [
  'Ana',
  'Beatriz',
  'Carlos',
  'Daniela',
  'Eduardo',
  'Fernanda',
  'Gabriel',
  'Helena',
  'Isabela',
  'João',
  'Larissa',
  'Lucas',
  'Mariana',
  'Mateus',
  'Natália',
  'Otávio',
  'Paula',
  'Rafael',
  'Sabrina',
  'Thiago',
  'Vitória',
  'Felipe',
  'Camila',
  'Rodrigo',
  'Juliana',
  'André',
  'Letícia',
  'Bruno',
  'Priscila',
  'Gustavo',
];
const MIDDLE = [
  'Beatriz',
  'Luiz',
  'Cristina',
  'Henrique',
  'Vitória',
  'Eduardo',
  'Clara',
  'Augusto',
  'Luíza',
  'Miguel',
];
const LAST = [
  'Carvalho',
  'Mendes',
  'Oliveira',
  'Santos',
  'Ferreira',
  'Rodrigues',
  'Almeida',
  'Nascimento',
  'Lima',
  'Araújo',
  'Ribeiro',
  'Gonçalves',
  'Barbosa',
  'Cardoso',
  'Monteiro',
  'Teixeira',
  'Moreira',
  'Cavalcanti',
  'Vasconcelos',
  'Albuquerque',
];
const used = new Set<string>();
function fullName(): string {
  for (;;) {
    const parts = [pick(FIRST)];
    if (rnd() < 0.45) parts.push(pick(MIDDLE));
    parts.push(pick(LAST));
    if (rnd() < 0.55) parts.push(pick(LAST));
    const n = [...new Set(parts)].join(' ');
    if (!used.has(n)) {
      used.add(n);
      return n;
    }
  }
}

// ---- four Ministries -------------------------------------------------------
interface Slot {
  sector: string;
  role: string;
  count: number;
}
interface Service {
  key: string;
  start: string;
  end: string;
  shifts?: { label: string; start: string; end: string }[];
}
interface Ministry {
  id: string;
  label: string;
  name: string;
  draft: boolean;
  slots: Slot[];
  sunday: Service[];
  wednesday: Service[];
}

const kidsSlots = (sectors: string[], prof: number, aux: number): Slot[] =>
  sectors.flatMap((sector) =>
    sector.startsWith('Recepção') || sector === 'Check-in'
      ? [{ sector, role: 'Recepcionista', count: prof + aux }]
      : [
          { sector, role: 'Professor', count: prof },
          { sector, role: 'Auxiliar', count: aux },
        ],
  );

const MINISTRIES: Ministry[] = [
  {
    id: 'xl',
    label: 'Extra grande (Kids × 4, ~50 por culto, 16 Setores)',
    name: 'Kids Vida Nova',
    draft: false,
    slots: kidsSlots(
      [
        'Berçário 1',
        'Berçário 2',
        'Maternal 1',
        'Maternal 2',
        'Jardim 1',
        'Jardim 2',
        'Primários 1',
        'Primários 2',
        'Juniores 1',
        'Juniores 2',
        'Pré-adolescentes',
        'Adolescentes',
        'Inclusão',
        'Louvor Kids',
        'Check-in',
        'Recepção',
      ],
      1,
      2,
    ),
    sunday: [
      { key: 'a', start: '09:00', end: '10:30' },
      { key: 'b', start: '11:00', end: '12:30' },
      { key: 'c', start: '18:30', end: '20:00' },
    ],
    wednesday: [{ key: 'w', start: '19:30', end: '21:00' }],
  },
  {
    id: 'l',
    label:
      'Grande (tamanho Kids, 4 Setores, ~13 por culto, um culto em 2 turnos)',
    name: 'Kids',
    draft: false,
    slots: [
      ...kidsSlots(['Berçário'], 1, 3),
      ...kidsSlots(['Maternal', 'Juniores'], 1, 2),
      { sector: 'Recepção', role: 'Recepcionista', count: 3 },
    ],
    sunday: [
      { key: 'a', start: '10:30', end: '12:00' },
      {
        key: 'b',
        start: '18:00',
        end: '21:00',
        shifts: [
          { label: '1º turno', start: '18:00', end: '19:30' },
          { label: '2º turno', start: '19:30', end: '21:00' },
        ],
      },
    ],
    wednesday: [{ key: 'w', start: '19:30', end: '21:00' }],
  },
  {
    id: 'm',
    label: 'Médio (tamanho Apoio, 3 Funções, 4–6 por culto, rascunho)',
    name: 'Apoio',
    draft: true,
    slots: [
      { sector: 'Templo', role: 'Recepção', count: 2 },
      { sector: 'Templo', role: 'Introdução', count: 2 },
      { sector: 'Templo', role: 'Oferta', count: 1 },
    ],
    sunday: [
      { key: 'a', start: '10:30', end: '12:00' },
      { key: 'b', start: '18:30', end: '20:00' },
    ],
    wednesday: [{ key: 'w', start: '19:30', end: '21:00' }],
  },
  {
    id: 's',
    label: 'Pequeno (tamanho Mídia, 2 Funções, 1 em cada)',
    name: 'Mídia',
    draft: false,
    slots: [
      { sector: 'Templo', role: 'Projeção', count: 1 },
      { sector: 'Templo', role: 'Som', count: 1 },
    ],
    sunday: [
      { key: 'a', start: '10:30', end: '12:00' },
      { key: 'b', start: '18:30', end: '20:00' },
    ],
    wednesday: [{ key: 'w', start: '19:30', end: '21:00' }],
  },
];

// The extra large again, its Sunday evening in two Shifts: at the
// recommended size that card is taller than an image, so it is cut by Shift
// and shows the "continuação" piece.
const XL = MINISTRIES[0] as Ministry;
MINISTRIES.splice(1, 0, {
  ...XL,
  id: 'xl2',
  label: 'Extra grande com turnos (o mesmo, domingo à noite em 2 turnos)',
  sunday: [
    ...XL.sunday.slice(0, 2),
    {
      key: 'c',
      start: '18:00',
      end: '21:00',
      shifts: [
        { label: '1º turno', start: '18:00', end: '19:30' },
        { label: '2º turno', start: '19:30', end: '21:00' },
      ],
    },
  ],
});

// March 2026: five Sundays (the last cancelled), four Wednesdays, and the
// special Event on Saturday the 21st.
const SUNDAYS = [
  '2026-03-01',
  '2026-03-08',
  '2026-03-15',
  '2026-03-22',
  '2026-03-29',
];
const CANCELLED = '2026-03-29';
const WEDNESDAYS = ['2026-03-04', '2026-03-11', '2026-03-18', '2026-03-25'];
const SPECIAL = '2026-03-21';

function buildData(m: Ministry) {
  const sectors = [...new Set(m.slots.map((s) => s.sector))].sort((a, b) =>
    a.localeCompare(b, 'pt-BR'),
  );
  const single = (xs: string[]) =>
    new Set(xs).size === 1 ? (xs[0] ?? null) : null;
  const singleSector = single(m.slots.map((s) => s.sector));
  const singleRole = single(m.slots.map((s) => s.role));
  const perService = m.slots.reduce((n, s) => n + s.count, 0);
  const pool = Array.from(
    { length: Math.max(4, Math.ceil(perService * 2.6)) },
    fullName,
  );
  let emptyLeft = m.draft ? 2 : 0;
  const sectorsFor = () => {
    const free = [...pool].sort(() => rnd() - 0.5);
    return sectors.map((name) => ({
      name,
      paletteIndex: sectors.indexOf(name),
      people: m.slots
        .filter((s) => s.sector === name)
        .flatMap((s) =>
          Array.from({ length: s.count }, () => {
            if (emptyLeft > 0 && rnd() < 0.08) {
              emptyLeft--;
              return { name: null, role: s.role };
            }
            return { name: free.pop() ?? fullName(), role: s.role };
          }),
        ),
    }));
  };
  const block = (s: Service) => ({
    label: null,
    cancelled: false,
    shifts: (s.shifts ?? [{ label: null, start: s.start, end: s.end }]).map(
      (sh) => ({
        label: sh.label,
        day: null,
        startTime: sh.start,
        endTime: sh.end,
        sectors: sectorsFor(),
      }),
    ),
  });
  const event = (day: string, title: string, services: Service[]) =>
    day === CANCELLED
      ? { startDay: day, endDay: day, title, cancelled: true, timeBlocks: [] }
      : {
          startDay: day,
          endDay: day,
          title,
          cancelled: false,
          timeBlocks: services.map(block),
        };
  const groups = [
    {
      kind: 'group',
      name: 'Domingos',
      events: SUNDAYS.map((d) => event(d, 'Culto de Domingo', m.sunday)),
    },
    {
      kind: 'group',
      name: 'Quartas',
      events: WEDNESDAYS.map((d) => event(d, 'Culto de Quarta', m.wednesday)),
    },
    {
      kind: 'catchAll',
      name: null as string | null,
      events: [
        event(SPECIAL, 'Culto da Virada', [
          { key: 'v', start: '20:00', end: '22:00' },
        ]),
      ],
    },
  ];
  return {
    ministry: { name: m.name },
    cycle: {
      name: 'Março 2026',
      startDate: '2026-03-01',
      endDate: '2026-03-31',
    },
    range: { from: '2026-03-01', to: '2026-03-31' },
    isDraft: m.draft,
    hasUnsentChanges: false,
    singleSector,
    singleRole,
    duplicateNames: [],
    parts: [
      {
        kind: 'all' as string,
        name: null as string | null,
        week: null as { from: string; to: string } | null,
        path: [] as { kind: string; name: string | null; week: unknown }[],
        singleSector,
        singleRole,
        groups,
      },
    ],
  };
}

// The size of each fake Ministry, shown above its layouts. Mirrors buildData.
function facts(m: Ministry): [string, string | number][] {
  const perService = m.slots.reduce((n, s) => n + s.count, 0);
  const people = Math.max(4, Math.ceil(perService * 2.6));
  const shifts = (xs: Service[]) =>
    xs.reduce((n, s) => n + (s.shifts?.length ?? 1), 0);
  const sundays = SUNDAYS.filter((d) => d !== CANCELLED).length;
  const staffed =
    sundays * shifts(m.sunday) + WEDNESDAYS.length * shifts(m.wednesday) + 1;
  const times = (xs: Service[]) =>
    xs
      .map((s) => s.start + (s.shifts ? ` (${s.shifts.length} turnos)` : ''))
      .join(', ');
  return [
    ['Setores', new Set(m.slots.map((s) => s.sector)).size],
    ['Funções', new Set(m.slots.map((s) => s.role)).size],
    ['Linhas por culto (Setor × Função)', m.slots.length],
    ['Pessoas por culto', perService],
    ['Cultos de domingo', times(m.sunday)],
    ['Cultos de quarta', times(m.wednesday)],
    [
      'Cultos em março',
      `${sundays * m.sunday.length + WEDNESDAYS.length * m.wednesday.length + 1} (+1 domingo cancelado)`,
    ],
    ['Vagas em março', perService * staffed],
    ['Voluntários diferentes', people],
    ...(m.draft
      ? [['Situação', 'Rascunho, 2 vagas sem ninguém'] as [string, string]]
      : []),
  ];
}

const firstLast = (n: string) => {
  const p = n.split(' ');
  return p.length <= 2 ? n : `${p[0]} ${p.at(-1)}`;
};
// deep copy with every name cut to first + last
const shortNames = (data: unknown) =>
  JSON.parse(JSON.stringify(data), (k, v) =>
    k === 'name' &&
    typeof v === 'string' &&
    v.split(' ').length > 2 &&
    !/^(Kids|Março)/.test(v)
      ? firstLast(v)
      : v,
  );

// ---- layouts -------------------------------------------------------------
interface Layout {
  id: string;
  label: string;
  template: string;
  media: 'print' | 'image' | 'cards';
  namePt: number;
  names: ('full' | 'short')[];
  inputs?: Record<string, string>;
}
const phone = (namePt: number, cols: number, label: string): Layout => ({
  id: `phone-${namePt}-${cols}`,
  label,
  template: `${HERE}/templates/phone-cards.typ`,
  media: 'cards',
  namePt,
  names: ['full'],
  inputs: { namePt: String(namePt), cols: String(cols) },
});
const LAYOUTS: Layout[] = [
  phone(11, 2, 'A · Novo visual, nomes médios (22 px), Setores 2 lado a lado'),
  phone(
    14.5,
    2,
    'B · Novo visual, nomes do tamanho de hoje (29 px), Setores 2 lado a lado',
  ),
  phone(
    8,
    3,
    'C · Novo visual, nomes no mínimo das paisagens (16 px), Setores 3 lado a lado',
  ),
  {
    id: 'cards',
    label: 'Cartões atuais, como estão hoje',
    template: 'apps/server/typst/templates/schedule-cards/main.typ',
    media: 'cards',
    namePt: 14.5,
    names: ['full'],
  },
];

rmSync(OUT, { recursive: true, force: true });
mkdirSync(join(OUT, 'payloads'), { recursive: true });

// ---- Separar ------------------------------------------------------------
// The export's split, done here on the built data the way the server cuts its
// rows: one part per Event group, per week (Monday to Sunday, inside March) or
// per Sector. Each part is its own render, as the image export sends it.
type Data = ReturnType<typeof buildData>;
type Part = Data['parts'][number];
type Group = Part['groups'][number];
type Event = Group['events'][number];
const SPLITS = [{ id: 'none', label: 'Sem separar' }] as const;
const WEEKS = [
  ['2026-03-01', '2026-03-01'],
  ['2026-03-02', '2026-03-08'],
  ['2026-03-09', '2026-03-15'],
  ['2026-03-16', '2026-03-22'],
  ['2026-03-23', '2026-03-29'],
  ['2026-03-30', '2026-03-31'],
] as const;

const withEvents = (groups: Group[], keep: (e: Event) => Event | null) =>
  groups.flatMap((g) => {
    const events = g.events.flatMap((e) => keep(e) ?? []);
    return events.length > 0 ? [{ ...g, events }] : [];
  });

function splitData(
  data: Data,
  by: (typeof SPLITS)[number]['id'],
): Data[] | null {
  const [whole] = data.parts;
  if (!whole) throw new Error('no part');
  const as = (part: Omit<Part, 'path'>): Data => ({
    ...data,
    parts: [
      {
        ...part,
        path: [{ kind: part.kind, name: part.name, week: part.week }],
      },
    ],
  });
  if (by === 'none') return [data];
  if (by === 'group')
    return whole.groups.map((g) =>
      as({
        ...whole,
        kind: g.kind === 'catchAll' ? 'catchAll' : 'group',
        name: g.name,
        groups: [g],
      }),
    );
  if (by === 'week')
    return WEEKS.flatMap(([from, to]) => {
      const groups = withEvents(whole.groups, (e) =>
        e.startDay >= from && e.startDay <= to ? e : null,
      );
      return groups.length > 0
        ? [
            as({
              ...whole,
              kind: 'week',
              name: null,
              week: { from, to },
              groups,
            }),
          ]
        : [];
    });
  if (whole.singleSector) return null; // one Sector: nothing to cut
  const sectors = [
    ...new Set(
      whole.groups.flatMap((g) =>
        g.events.flatMap((e) =>
          e.timeBlocks.flatMap((b) =>
            b.shifts.flatMap((sh) => sh.sectors.map((x) => x.name)),
          ),
        ),
      ),
    ),
  ];
  return sectors.map((name) => {
    const groups = withEvents(whole.groups, (e) => ({
      ...e,
      timeBlocks: e.timeBlocks.map((b) => ({
        ...b,
        shifts: b.shifts.map((sh) => ({
          ...sh,
          sectors: sh.sectors.filter((x) => x.name === name),
        })),
      })),
    }));
    const roles = new Set(
      groups.flatMap((g) =>
        g.events.flatMap((e) =>
          e.timeBlocks.flatMap((b) =>
            b.shifts.flatMap((sh) =>
              sh.sectors.flatMap((x) => x.people.map((p) => p.role)),
            ),
          ),
        ),
      ),
    );
    return as({
      ...whole,
      kind: 'sector',
      name,
      singleSector: name,
      singleRole: roles.size === 1 ? ([...roles][0] ?? null) : null,
      groups,
    });
  });
}

function render(id: string, layout: Layout, data: unknown) {
  const payload = scheduleExportRenderPayload({
    media: layout.media,
    data: data as never,
    locale: 'pt-BR' as never,
  });
  const payloadPath = `/${HERE}/out/payloads/${id}.json`;
  writeFileSync(join(ROOT, payloadPath), JSON.stringify(payload));
  const pdf = join(OUT, `${id}.pdf`);
  execFileSync(TYPST, [
    'compile',
    '--root',
    ROOT,
    '--font-path',
    FONTS,
    '--ignore-system-fonts',
    '--creation-timestamp',
    '1767225600',
    '--input',
    `payload_file=${payloadPath}`,
    '--input',
    `logo=/${HERE}/logo.png`,
    ...Object.entries(layout.inputs ?? {}).flatMap(([k, v]) => [
      '--input',
      `${k}=${v}`,
    ]),
    join(ROOT, layout.template),
    pdf,
  ]);
  // 144 ppi, as the server renders the cards: 1pt is 2 px
  execFileSync('pdftoppm', ['-png', '-r', '144', pdf, join(OUT, id)]);
  const sizes = [
    ...execFileSync('pdfinfo', ['-f', '1', '-l', '999', pdf])
      .toString()
      .matchAll(/Page\s+\d+ size:\s+([\d.]+) x ([\d.]+)/g),
  ].map((x) => [Number(x[1]), Number(x[2])] as const);
  const images = readdirSync(OUT)
    .filter((f) => new RegExp(`^${id}-\\d+\\.png$`).test(f))
    .sort(
      (a, b) =>
        Number(a.match(/(\d+)\.png$/)?.[1]) -
        Number(b.match(/(\d+)\.png$/)?.[1]),
    );
  return { images, sizes, partName: payload.text.parts[0]?.name ?? null };
}

const results: Record<string, unknown>[] = [];
for (const m of MINISTRIES) {
  const full = buildData(m);
  for (const split of SPLITS) {
    const parts = splitData(full, split.id);
    if (!parts) continue;
    for (const layout of LAYOUTS) {
      for (const names of layout.names) {
        const id = `${m.id}-${split.id}-${layout.id}-${names}`;
        const images: string[] = [];
        const labels: (string | null)[] = [];
        const sizes: (readonly [number, number])[] = [];
        parts.forEach((part, pi) => {
          const r = render(
            `${id}-p${String(pi + 1).padStart(2, '0')}`,
            layout,
            names === 'full' ? part : shortNames(part),
          );
          images.push(...r.images);
          sizes.push(...r.sizes);
          labels.push(...r.images.map(() => r.partName));
        });
        const namePx = layout.namePt * 2;
        results.push({
          ministry: m.id,
          split: split.id,
          layout: layout.id,
          names,
          images: images.map((f) => `out/${f}?v=${STAMP}`),
          labels,
          dims: sizes.map(
            ([w, h]) => `${Math.round(w * 2)}×${Math.round(h * 2)}`,
          ),
          pdf: `out/${id}-p01.pdf?v=${STAMP}`,
          namePx: Math.round(namePx * 10) / 10,
        });
        console.log(
          `${id}: ${parts.length} part(s), ${images.length} image(s), names ${namePx.toFixed(1)} px`,
        );
      }
    }
  }
}

const sizes = results.map((r) =>
  [
    r.ministry,
    r.split,
    r.layout,
    r.names,
    (r.images as string[]).length,
    r.namePx,
    (r.dims as string[]).join(' '),
  ].join('\t'),
);
writeFileSync(
  join(ROOT, HERE, 'sizes.tsv'),
  ['ministry\tsplit\tlayout\tnames\timages\tname_px\tdims', ...sizes].join(
    '\n',
  ) + '\n',
);
const html = (await Bun.file(join(ROOT, HERE, 'gallery.html')).text()).replace(
  '/*DATA*/',
  JSON.stringify({
    ministries: MINISTRIES.map((m) => ({
      id: m.id,
      label: m.label,
      facts: facts(m),
    })),
    layouts: LAYOUTS.map(({ id, label }) => ({ id, label })),
    splits: SPLITS,
    results,
  }),
);
writeFileSync(join(ROOT, HERE, 'index.html'), html);
console.log('wrote index.html');
