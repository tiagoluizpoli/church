// Schedule export, Datas em linhas (#1509, spec #1507): landscape A4 pages,
// each one image of 1600×1131 px. Every service in date and time order down
// the left, at most 5 Sectors across a table (a split by Sector: its Roles),
// names in the cells; each group of 5 runs through every date before the next
// starts. From the locked prototype (prototype/schedule-export-landscape-gallery,
// dates-down.typ); the header and look are Datas em colunas'. The shared look
// (payload, colours, header, names, dates) is ../_shared/shared.typ.
#import "../_shared/shared.typ": *

#let max-units = 5

#show: landscape
// A service never splits across images; the Sector header repeats.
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

#let rows-table(sits, chunk) = {
  // A time column when a service has several Shifts: one row per Shift.
  let multi = sits.any(s => s.shifts.len() > 1)
  let lead = (70pt,) + (if multi { (62pt,) } else { () })
  let unit-head(u) = table.cell(fill: tint(u.sector.paletteIndex), stroke: (left: 0.75pt + bd), {
    if u.role == none { text(weight: "bold", fill: colour(u.sector.paletteIndex), u.sector.name) } else {
      text(weight: "bold", fill: colour(u.sector.paletteIndex), u.role)
      linebreak()
      text(size: 6pt, fill: mfg, u.sector.name)
    }
  })
  // Only cancelled services: one blank column for their red rows.
  let width = calc.max(chunk.len(), 1)
  let heads = if chunk.len() == 0 { (table.cell(fill: acc, []),) } else { chunk.map(unit-head) }
  let header = table.header(repeat: true, ..lead.map(_ => table.cell(fill: acc, [])), ..heads)
  let cells = ()
  let prev = none
  for s in sits {
    // A firm line between days, a light one between services of one day.
    let top = if prev == none { none } else if prev == s.day { light } else { firm }
    prev = s.day
    let n = calc.max(s.shifts.len(), 1)
    // The date cell spans the service's Shift rows: an image never ends between them.
    let date-cell(colspan) = table.cell(rowspan: n, colspan: colspan, fill: if s.cancelled { des-bg } else { acc }, stroke: (top: top), {
      row-mark(s)
      when(s)
      if s.start != "" or s.title != none { linebreak(); when-detail(s) }
    })
    if s.cancelled {
      cells.push(date-cell(lead.len()))
      cells.push(table.cell(colspan: width, fill: des-bg, stroke: (top: top), align: center + horizon,
        text(size: 8.5pt, weight: "bold", fill: des, t.noService)))
      continue
    }
    cells.push(date-cell(if multi and n == 1 { 2 } else { 1 }))
    for (si, sh) in s.shifts.enumerate() {
      let row-top = if si == 0 { top } else { light }
      if multi and n > 1 { cells.push(table.cell(fill: soft, stroke: (top: row-top), shift-time(sh))) }
      for u in chunk {
        let body = if u.role != none { names-or-dash(people(sh, u.sector.name, u.role)) } else {
          let rs = sh.sectors.filter(x => x.name == u.sector.name).map(x => x.people.map(p => p.role)).flatten().dedup()
          if rs.len() == 0 { text(fill: mfg, "—") } else {
            stack(spacing: 4pt, ..rs.map(r => stack(spacing: 2pt, text(size: 6pt, fill: mfg, r), names(people(sh, u.sector.name, r)))))
          }
        }
        cells.push(table.cell(stroke: (top: row-top, left: 0.75pt + bd), { row-mark(s); body }))
      }
    }
  }
  block(stroke: 0.75pt + bd, radius: 6pt, clip: true, width: 100%, fill: white, spacing: 9pt,
    table(columns: lead + (1fr,) * width, inset: 5pt, stroke: none, header, ..cells))
}

// Each part starts a fresh image, named in its header; each group of 5
// columns runs through every date before the next.
#for (pi, part) in data.parts.enumerate() {
  if pi > 0 { pagebreak() }
  part-mark(pi)
  let sits = sittings(part)
  let us = units(part, sits.filter(s => not s.cancelled))
  let groups = if us.len() == 0 { ((),) } else { us.chunks(max-units) }
  for chunk in groups { rows-table(sits, chunk) }
}
