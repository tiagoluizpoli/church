// PROTOTYPE, throwaway (#1499). Layout 2, Dates down (Datas nas linhas):
// every service in date order down the left, with its date and whole time
// block; Sectors across (or the Roles of a one-Sector Ministry), names in the
// cells. A block with several Shifts gets a row per Shift, each under the
// same time tag. A cancelled service is one red row.
#import "common.typ": *
#show: setup

#let quiet = 0.5pt + mut
#let edge = 1.4pt + pri
#let max-units = 5
#let sectored = part.singleSector == none
#let live = sittings.filter(s => s.cancelled == none)
// a column unit: a Sector (its Roles inside), or a Role of the one Sector
#let units = if live.len() == 0 { () } else if sectored {
  shape(live).map(sec => (sector: sec, role: none))
} else {
  let sec = shape(live).first()
  if part.singleRole == none { sec.roles.map(r => (sector: sec, role: r)) } else { ((sector: sec, role: none),) }
}
#let multi = live.any(s => s.shifts.len() > 1)

#for chunk in units.chunks(max-units) {
  let lead = (70pt,) + (if multi { (62pt,) } else { () })
  let columns = lead + (1fr,) * chunk.len()
  let unit-head(u) = if u.role != none or not sectored {
    table.cell(fill: acc, stroke: (left: 0.75pt + bd), text(size: 7pt, weight: "bold", fill: mfg, if u.role != none { u.role } else { t.columns.people }))
  } else {
    table.cell(fill: tint(u.sector.paletteIndex), stroke: (left: 0.75pt + bd), text(weight: "bold", fill: colour(u.sector.paletteIndex), u.sector.name))
  }
  let header = table.header(repeat: true, ..lead.map(_ => table.cell(fill: acc, [])), ..chunk.map(unit-head))
  let cells = ()
  let prev = none
  for s in sittings {
    // a firm line between days, a light one between services of one day
    let top = if prev == none { none } else if prev == s.day { 0.9pt + bd } else { edge }
    prev = s.day
    let date-cell(rowspan, colspan) = table.cell(rowspan: rowspan, colspan: colspan, fill: if s.cancelled != none { des-bg } else { acc }, stroke: (top: top), {
      row-mark(s.day)
      when(s)
      if s.start != "" or s.title != none { linebreak(); when-detail(s) }
    })
    if s.cancelled != none {
      cells.push(date-cell(1, lead.len()))
      cells.push(table.cell(colspan: chunk.len(), fill: des-bg, stroke: (top: top), align: center + horizon,
        text(size: 8.5pt, weight: "bold", fill: des, s.cancelled)))
      continue
    }
    let n = s.shifts.len()
    cells.push(date-cell(n, if multi and n == 1 { 2 } else { 1 }))
    for (si, sh) in s.shifts.enumerate() {
      // a Shift's row is set apart from the next by a clear line
      let row-top = if si == 0 { top } else { 0.9pt + bd }
      if n > 1 { cells.push(table.cell(fill: oklch(97.6%, 0.006, 245deg), stroke: (top: row-top), shift-time(sh))) }
      for u in chunk {
        let body = if u.role != none or part.singleRole != none {
          names-or-dash(people(sh, u.sector.name, u.role))
        } else {
          let rs = sh.sectors.filter(x => x.name == u.sector.name).map(x => x.people.map(p => p.role)).flatten().dedup()
          if rs.len() == 0 { text(fill: mfg, "—") } else {
            stack(spacing: 4pt, ..rs.map(r => stack(spacing: 2pt, role-caption(r), names(people(sh, u.sector.name, r)))))
          }
        }
        cells.push(table.cell(stroke: (top: row-top, left: 0.75pt + bd), { row-mark(s.day); body }))
      }
    }
  }
  block(stroke: 0.75pt + bd, radius: 6pt, clip: true, width: 100%, fill: white, spacing: 9pt,
    table(columns: columns, inset: (x: 5pt, y: 5pt), stroke: none, header, ..cells))
}
