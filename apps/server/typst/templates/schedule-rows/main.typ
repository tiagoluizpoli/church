// Schedule export, Datas em linhas (#1509, spec #1507): landscape A4 pages,
// each one image of 1600×1131 px. Every service in the server's order down
// the left (date and time; stacked parts, spec #1522, each under a row naming
// the part), at most 5 Sectors across a table (a split by Sector: its Roles,
// the Sector named once over them), names in the cells; each group of 5 runs
// through every date before the next starts. From the locked prototype
// (prototype/schedule-export-landscape-gallery, dates-down.typ); the header and look are Datas em colunas'. The shared look
// (payload, colours, header, names, dates) is ../_shared/shared.typ.
#import "../_shared/shared.typ": *

#let max-units = 5

#show: landscape
// A service splits across images only when taller than one; the Sector
// header (with its Roles) repeats.
#set table.cell(breakable: false)

// A column: a Sector with its Roles inside, or, when the part holds one
// Sector, one of its Roles.
#let units(part, live) = {
  let secs = shape(live)
  if part.singleSector == none { secs.map(sec => (sector: sec, role: none)) } else {
    secs.map(sec => sec.roles.map(r => (sector: sec, role: r))).flatten()
  }
}

#let firm = 1.4pt + pri
#let light = 0.9pt + bd

#let rows-table(sits, chunk) = context {
  // A time column when a service has several Shifts: one row per Shift.
  let multi = sits.any(s => s.shifts.len() > 1)
  let lead = (70pt,) + (if multi { (62pt,) } else { () })
  // A column head in its Sector's colour; `top` a line over a Role under
  // its Sector, on a lighter tint.
  let named(sec, body, colspan: 1, top: none) = table.cell(colspan: colspan,
    fill: if top == none { tint(sec.paletteIndex) } else { tint(sec.paletteIndex).lighten(50%) },
    stroke: (left: 0.75pt + bd, top: top), text(weight: "bold", fill: colour(sec.paletteIndex), body))
  // Role columns come only from a table of one Sector, which the header
  // already names (the part, or the Ministry's only Sector): each column is
  // headed by its Role alone.
  // Only cancelled services: one blank column for their red rows.
  let width = calc.max(chunk.len(), 1)
  let heads = if chunk.len() == 0 { (table.cell(fill: acc, []),) } else {
    chunk.map(u => named(u.sector, if u.role != none { u.role } else { u.sector.name }))
  }
  let header-cells = (..lead.map(_ => table.cell(fill: acc, [])), ..heads)
  let columns = lead + (1fr,) * width
  // The height of some rows of this table.
  let tall(cells) = measure(block(width: body-width, table(columns: columns, inset: 5pt, stroke: none, ..cells))).height
  // Stacked: a label row before the part's run, a level-2 header,
  // so it never ends an image and repeats atop an image the run continues on.
  let runs = runs-of(sits)
  let label(g, top) = table.cell(colspan: lead.len() + width, stroke: (top: top),
    inset: (x: 5pt, top: 4pt, bottom: 3pt), run-label(g))
  let room = body-height - tall(header-cells) - (if runs.len() == 0 { 0pt } else { tall((label(runs.first().label, none),)) }) - 2pt
  // A column's people in one Shift, by Role, `lo` to `hi` counted down the
  // column: a later piece of a Shift row too tall for an image shows only
  // its share, and nothing once the column has run out.
  let column(sh, u, lo, hi) = {
    let rs = if u.role != none { (u.role,) } else {
      sh.sectors.filter(x => x.name == u.sector.name).map(x => x.people.map(p => p.role)).flatten().dedup()
    }
    let groups = ()
    let offset = 0
    for r in rs {
      let ps = people(sh, u.sector.name, r)
      groups.push((role: r, people: slice-of(ps, calc.max(0, lo - offset), if hi == none { none } else { calc.max(0, hi - offset) })))
      offset += ps.len()
    }
    (groups: groups.filter(g => lo == 0 or g.people.len() > 0), count: offset)
  }
  let body(sh, u, lo, hi) = {
    let groups = column(sh, u, lo, hi).groups
    if u.role != none { if groups.len() > 0 { names-or-dash(groups.first().people) } } else if groups.len() == 0 {
      if lo == 0 { text(fill: mfg, "—") }
    } else {
      stack(spacing: 4pt, ..groups.map(g => stack(spacing: 2pt, text(size: 6.5pt, weight: "bold", fill: colour(u.sector.paletteIndex), g.role), names(g.people))))
    }
  }
  let time-cell(sh, lo, row-top) = table.cell(fill: soft, stroke: (top: row-top), {
    shift-time(sh)
    if lo > 0 { linebreak(); text(size: 6pt, weight: "bold", fill: mfg, t.continued) }
  })
  let unit-cells(s, sh, lo, hi, row-top) = chunk.map(u => table.cell(stroke: (top: row-top, left: 0.75pt + bd), { row-mark(s); body(sh, u, lo, hi) }))
  // A Shift row as one row of this table, for its height.
  let row-height(s, sh, lo, hi) = tall((
    table.cell(colspan: if multi { 1 } else { lead.len() }, []),
    ..(if multi { (time-cell(sh, lo, none),) } else { () }),
    ..unit-cells(s, sh, lo, hi, none),
  ))
  // A service's Shift rows, each cut between names into pieces that fit an
  // image when it is taller than one.
  let lines(s) = {
    let out = ()
    for sh in s.shifts {
      if row-height(s, sh, 0, none) <= room { out.push((sh: sh, lo: 0, hi: none)); continue }
      let most = calc.max(0, ..chunk.map(u => column(sh, u, 0, none).count))
      let lo = 0
      for k in range(1, most) {
        if row-height(s, sh, lo, k + 1) > room {
          out.push((sh: sh, lo: lo, hi: k))
          lo = k
        }
      }
      out.push((sh: sh, lo: lo, hi: none))
    }
    out
  }
  // A service's rows. The date cell spans its Shift rows, so an image ends
  // only between services. As a last resort, a service taller than an image
  // (`split`) gives each row its own date cell, a later one saying
  // "continuação", so it breaks between its rows and every image names it.
  let service(s, top, split: false) = {
    let cells = ()
    let ls = if s.cancelled { () } else { lines(s) }
    let n = calc.max(ls.len(), 1)
    let date-cell(colspan, rows: n, later: false, edge: top) = table.cell(rowspan: rows, colspan: colspan, fill: if s.cancelled { des-bg } else { acc }, stroke: (top: edge), {
      row-mark(s)
      when(s)
      if s.start != "" or s.title != none { linebreak(); when-detail(s) }
      if later { linebreak(); text(size: 6pt, weight: "bold", fill: mfg, t.continued) }
    })
    if s.cancelled {
      cells.push(date-cell(lead.len()))
      cells.push(table.cell(colspan: width, fill: des-bg, stroke: (top: top), align: center + horizon,
        text(size: 8.5pt, weight: "bold", fill: des, t.cancelled)))
      return cells
    }
    if not split { cells.push(date-cell(if multi and n == 1 { 2 } else { 1 })) }
    for (li, line) in ls.enumerate() {
      let row-top = if li == 0 { top } else { light }
      if split { cells.push(date-cell(1, rows: 1, later: li > 0, edge: row-top)) }
      if multi and n > 1 { cells.push(time-cell(line.sh, line.lo, row-top)) }
      cells += unit-cells(s, line.sh, line.lo, line.hi, row-top)
    }
    cells
  }
  let cells = ()
  let prev = none
  let starts = runs.map(run => run.from)
  for (i, s) in sits.enumerate() {
    // A firm line between days, a light one between services of one day.
    let top = if prev == none { none } else if prev == s.day { light } else { firm }
    prev = s.day
    // The label takes the service's line; a light one sets the service off.
    if i in starts {
      cells.push(table.header(level: 2, repeat: true, label(s.run, top)))
      top = light
    }
    let rows = service(s, top)
    cells += if tall(rows) > room { service(s, top, split: true) } else { rows }
  }
  block(stroke: 0.75pt + bd, radius: 6pt, clip: true, width: 100%, fill: white, spacing: 9pt,
    table(columns: columns, inset: 5pt, stroke: none, table.header(repeat: true, ..header-cells), ..cells))
}

// A `fresh` part starts a fresh image, named in its header; else it runs on
// under its label; each group of 5 columns runs through every date before
// the next.
#for (pi, part) in data.parts.enumerate() {
  if pi > 0 and t.parts.at(pi).fresh { pagebreak() }
  part-mark(pi)
  let sits = sittings(part, label: part-label(pi))
  let us = units(part, sits.filter(s => not s.cancelled))
  let groups = if us.len() == 0 { ((),) } else { us.chunks(max-units) }
  for chunk in groups { rows-table(sits, chunk) }
}
