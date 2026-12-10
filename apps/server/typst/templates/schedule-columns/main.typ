// Schedule export, Datas em colunas (#1508, spec #1507): landscape A4 pages,
// each one image of 1600×1131 px. Every service in the server's order across
// the top (date and time; stacked parts, spec #1522, each under a band naming
// the part), at most 6 a table; down the left each Sector's name turned in a
// strip of its colour beside its Role rows. From the
// locked prototype (prototype/schedule-export-landscape-gallery,
// dates-across.typ). The shared look (payload, colours, header, names,
// dates) is ../_shared/shared.typ.
#import "../_shared/shared.typ": *

#let max-cols = 6
#let quiet = 0.5pt + mut
#let sector-edge = 0.9pt + bd
// Stacked, where one part ends and the next begins inside a table.
#let part-edge = 1.4pt + pri
#let role-pt = 7.5pt

#show: landscape
// A Role row never splits across images; the date header repeats.
#set table.cell(breakable: false)

// A service's people in one Role, each Shift in its box when it has
// several; `lo`–`hi` the names of a later piece of a Role row too tall for
// an image, which leaves out a Shift with none left.
#let shift-names(s, sector, role, lo: 0, hi: none) = {
  let held(sh) = slice-of(people(sh, sector, role), lo, hi)
  let shown = if lo == 0 { s.shifts } else { s.shifts.filter(sh => held(sh).len() > 0) }
  if s.shifts.len() == 1 and s.shifts.first().day == none {
    if shown.len() > 0 { names-or-dash(held(shown.first())) }
  } else {
    stack(spacing: 5pt, ..shown.map(sh => shift-box(sh, names-or-dash(held(sh)))))
  }
}

// Consecutive services, at most `max-cols` held ones a table; a cancelled
// service is a narrow strip that does not count.
#let chunks(sits) = {
  let out = ()
  let cur = ()
  let live = 0
  for s in sits {
    if not s.cancelled and live == max-cols {
      out.push(cur)
      cur = ()
      live = 0
    }
    cur.push(s)
    if not s.cancelled { live += 1 }
  }
  if cur.len() > 0 { out.push(cur) }
  out
}

// `id` names the table, for the marks that say which image each of its Role
// rows landed on.
#let columns-table(sits, id) = context {
  let secs = shape(sits.filter(s => not s.cancelled))
  // Only cancelled services: one row for their strips.
  let rows-of = if secs.len() == 0 { ((name: none, paletteIndex: 0, roles: (none,)),) } else { secs }
  // The Sector and Role columns are as wide as their longest name, up to
  // a cap past which a name wraps.
  let widest(words, cap, ..style) = calc.min(cap, calc.max(0pt, ..words.map(w => measure(text(..style, w)).width))) + 10pt
  let named = rows-of.filter(sec => sec.name != none)
  let label-width = calc.max(
    widest(named.map(sec => sec.name), 84pt, size: 7pt, weight: "bold"),
    widest(named.map(sec => sec.roles).flatten().filter(r => r != none), 84pt, size: role-pt, weight: "medium"),
  )
  let strip-width = if named.len() > 0 { 13pt } else { 0pt }
  // A short last table keeps the width a full one gives each service.
  // (a cancelled strip is narrow and does not count as a service).
  let strips = sits.filter(s => s.cancelled).len()
  let room-for = body-width - strip-width - label-width - 1.5pt
  let col = room-for / max-cols
  // The line left of a service: firm where a stacked part begins mid-table.
  let edge(i) = if i > 0 and sits.at(i).run-start { part-edge } else { sector-edge }
  let full = (sits.len() - strips) * col + strips * 40pt >= room-for
  let columns = (strip-width, label-width) + sits.map(s => if s.cancelled { 40pt } else if full { 1fr } else { col })
  // A cancelled service says so in its repeating header, on every image.
  let head(i, s) = if s.cancelled {
    table.cell(fill: des-bg, stroke: (left: edge(i)), inset: (x: 2pt, y: 3pt), align: center,
      text(weight: "bold", fill: des, {
        text(size: 6.5pt, upper(weekday(s.day))); linebreak(); text(size: 8pt, date(s.day))
        v(3pt)
        text(size: 7.5pt, t.noService.split(" ").map(w => [#w]).join(linebreak()))
      }))
  } else {
    table.cell(fill: acc, stroke: (left: edge(i)), { when(s); linebreak(); when-detail(s) })
  }
  // Stacked: a slim band over the date header names the part across its
  // columns, repeating with the header on every image.
  let runs = runs-of(sits)
  let band = if runs.len() == 0 { () } else {
    (table.cell(colspan: 2, []),
      ..runs.enumerate().map(((i, run)) => table.cell(colspan: run.count, inset: (x: 5pt, top: 4pt, bottom: 3pt),
        stroke: (left: if i == 0 { none } else { edge(run.from) }), run-label(run.label))))
  }
  let heads = (..band, table.cell(colspan: 2, fill: acc, []), ..sits.enumerate().map(((i, s)) => head(i, s)))
  // A Role row's Role; `first` names the Sector above
  // it when its strip is too short for the turned name. A later piece of a row too tall for an image says
  // "continuação". `mark` says which image the row is on.
  let label(sec, role, lo, top, first: true, mark: none) = {
    let body = {
      mark
      let parts = ()
      if first and sec.name != none {
        parts.push(text(size: 7pt, weight: "bold", fill: colour(sec.paletteIndex), sec.name))
      }
      if role != none { parts.push(text(size: role-pt, weight: "medium", fill: fg, role)) }
      if lo > 0 { parts.push(text(size: 6pt, fill: mfg, t.continued)) }
      stack(spacing: 3pt, ..parts)
    }
    if sec.name == none { table.cell(colspan: 2, stroke: (top: top), body) } else {
      table.cell(stroke: (top: top), body)
    }
  }
  let held(s, sec, role, lo, hi, top, left: sector-edge) = table.cell(stroke: (top: top, left: left), { row-mark(s); shift-names(s, sec.name, role, lo: lo, hi: hi) })
  // The height of a header or Role row, as one row of this table.
  let tall(cells) = measure(block(width: body-width, table(columns: columns, inset: 5pt, stroke: none, ..cells))).height
  let room = body-height - tall(heads) - 2pt
  let row-height(sec, role, lo, hi) = tall((
    ..(if sec.name == none { () } else { (table.cell([]),) }),
    label(sec, role, lo, none),
    ..sits.map(s => if s.cancelled { table.cell([]) } else { held(s, sec, role, lo, hi, none) })))
  // Each Role row, cut between names into pieces that fit an image when it
  // is taller than one.
  let lines = ()
  for (ki, sec) in rows-of.enumerate() {
    for (ri, role) in sec.roles.enumerate() {
      let top = if ki == 0 and ri == 0 { none } else if ri == 0 { sector-edge } else { quiet }
      let most = calc.max(0, ..sits.filter(s => not s.cancelled).map(s => s.shifts.map(sh => people(sh, sec.name, role).len())).flatten())
      if row-height(sec, role, 0, none) <= room {
        lines.push((ki: ki, sec: sec, role: role, lo: 0, hi: none, top: top))
        continue
      }
      let lo = 0
      for k in range(1, most) {
        if row-height(sec, role, lo, k + 1) > room {
          lines.push((ki: ki, sec: sec, role: role, lo: lo, hi: k, top: if lo == 0 { top } else { quiet }))
          lo = k
        }
      }
      lines.push((ki: ki, sec: sec, role: role, lo: lo, hi: none, top: if lo == 0 { top } else { quiet }))
    }
  }
  // The image each Role row landed on in the last layout pass. A Sector's
  // cell spans its rows on one image; a Sector that goes on to the next
  // image starts a new cell there, so every image names its Sectors.
  let landed = (:)
  for m in query(<sector-line>).filter(m => m.value.table == id) {
    landed.insert(str(m.value.line), m.location().page())
  }
  let image-of(n) = landed.at(str(n), default: none)
  let spans = (:)
  let start = 0
  for n in range(1, lines.len() + 1) {
    if n == lines.len() or lines.at(n).ki != lines.at(start).ki or image-of(n) != image-of(start) {
      spans.insert(str(start), n - start)
      start = n
    }
  }
  // A Sector's run of rows on one image: its name, in its colour, turned on
  // its side in a strip when the rows are tall enough for it, else written
  // above the first Role.
  let upright(sec) = measure(text(size: 7pt, weight: "bold", sec.name)).width + 10pt
  let fits = (:)
  for (k, count) in spans {
    let n = int(k)
    let line = lines.at(n)
    if line.sec.name != none {
      let height = range(n, n + count).map(i => { let l = lines.at(i); row-height(l.sec, l.role, l.lo, l.hi) }).sum()
      fits.insert(k, upright(line.sec) <= height)
    }
  }
  let strip(sec, rows, top, turned) = table.cell(rowspan: rows, breakable: true, inset: 0pt,
    stroke: (top: top), align: center + horizon,
    if turned { rotate(-90deg, reflow: true, text(size: 7pt, weight: "bold", fill: colour(sec.paletteIndex), sec.name)) })
  let cells = ()
  for (n, line) in lines.enumerate() {
    let k = str(n)
    if line.sec.name != none and k in spans {
      cells.push(strip(line.sec, spans.at(k), if n == 0 { none } else if line.top == quiet { quiet } else { sector-edge }, fits.at(k, default: false)))
    }
    cells.push(label(line.sec, line.role, line.lo, line.top, first: k in spans and not fits.at(k, default: false), mark: [#metadata((table: id, line: n)) <sector-line>]))
    for (i, s) in sits.enumerate() {
      if s.cancelled {
        // The strip runs down the whole table, breaking with it.
        if n == 0 {
          cells.push(table.cell(rowspan: lines.len(), breakable: true, fill: des-bg, stroke: (left: edge(i)), row-mark(s)))
        }
        continue
      }
      cells.push(held(s, line.sec, line.role, line.lo, line.hi, line.top, left: edge(i)))
    }
  }
  block(stroke: 0.75pt + bd, radius: 6pt, clip: true, width: if full { 100% } else { auto }, fill: white, spacing: 9pt,
    table(columns: columns, inset: 5pt, stroke: none, table.header(repeat: true, ..heads), ..cells))
}

// Each part starts a fresh image, named in its header. Stacked, the parts'
// services run on as one line of tables: a part picks up in the same table
// where the one before it ends, under its band, behind a firm line.
#if stacked {
  let sits = data.parts.enumerate().map(((pi, part)) => sittings(part, label: part-label(pi))).flatten()
  for (ci, chunk) in chunks(sits).enumerate() { columns-table(chunk, str(ci)) }
} else {
  for (pi, part) in data.parts.enumerate() {
    if pi > 0 { pagebreak() }
    part-mark(pi)
    for (ci, sits) in chunks(sittings(part)).enumerate() { columns-table(sits, str(pi) + "-" + str(ci)) }
  }
}
