// PROTOTYPE, throwaway (#1499). Layout 2, Dates down (Datas nas linhas):
// one block per service; dates down, Sectors across (Roles across for a
// one-Sector Ministry), names in the cells; Shifts as time bands per date.
// More than five Sectors continue in a second table of the same service.
#import "common.typ": *
#show: setup

#let quiet = 0.5pt + mut
#let edge = 1.6pt + pri
#let max-units = 5

#for svc in services {
  let multi = svc.shifts.len() > 1
  let sectored = part.singleSector == none
  // a column unit: a Sector (its Roles inside), or a Role of the one Sector
  let units = if sectored {
    svc.shifts.map(s => s.sectors).flatten().dedup(key: x => x.name).map(sec => (sector: sec, role: none))
  } else {
    let sec = svc.shifts.first().sectors.first()
    if part.singleRole == none { svc.shifts.map(s => s.sectors).flatten().map(x => x.roles).flatten().dedup().map(r => (sector: sec, role: r)) } else { ((sector: sec, role: none),) }
  }
  let chunks = units.chunks(max-units)
  for (ci, chunk) in chunks.enumerate() {
    let name = svc.name + if chunks.len() > 1 { " (" + str(ci + 1) + "/" + str(chunks.len()) + ")" }
    let lead = (64pt,) + (if multi { (72pt,) } else { () })
    let columns = lead + (1fr,) * chunk.len()
    let cols = columns.len()
    let unit-head(u) = if u.role != none or not sectored {
      table.cell(fill: acc, stroke: (left: 0.75pt + bd), text(size: 9pt, weight: "bold", fill: mfg, if u.role != none { u.role } else { t.columns.people }))
    } else {
      table.cell(fill: tint(u.sector.paletteIndex), stroke: (left: 0.75pt + bd), text(weight: "bold", fill: colour(u.sector.paletteIndex), u.sector.name))
    }
    let header = table.header(repeat: true,
      table.cell(colspan: cols, fill: pri, inset: (x: 9pt, y: 6pt), bar(name)),
      ..lead.map(_ => table.cell(fill: acc, [])),
      ..chunk.map(unit-head),
    )
    let cells = ()
    for (ei, ev) in svc.events.enumerate() {
      let top = if ei == 0 { none } else { edge }
      let date-cell(span) = table.cell(rowspan: span, fill: if ev.cancelled { des-bg } else { acc }, stroke: (top: top), {
        row-mark(name)
        text(size: 8.5pt, weight: "bold", fill: if ev.cancelled { des } else { mfg }, upper(weekday(ev.startDay)))
        linebreak()
        text(size: 12pt, weight: "bold", fill: if ev.cancelled { des } else { fg }, date(ev.startDay))
      })
      if ev.cancelled or ev.timeBlocks.at(svc.bi).cancelled {
        cells.push(date-cell(1))
        cells.push(table.cell(colspan: cols - 1, fill: des-bg, stroke: (top: top), align: center + horizon,
          text(size: 11pt, weight: "bold", fill: des, if ev.cancelled { t.noService } else { t.cancelled })))
        continue
      }
      cells.push(date-cell(svc.shifts.len()))
      for (si, s) in svc.shifts.enumerate() {
        // a firm line between a date's Shifts, so where one ends is plain
        let row-top = if si == 0 { top } else { 1pt + color.mix((pri, 45%), (white, 55%)) }
        if multi {
          cells.push(table.cell(fill: shift-fill, stroke: (top: row-top), shift-text(s.shift)))
        }
        for u in chunk {
          let body = if u.role != none or part.singleRole != none {
            let c = cell(svc, ev, si, u.sector.name, u.role)
            if c.people.len() == 0 { text(fill: mfg, "—") } else { names(c.people) }
          } else {
            let roles = s.sectors.filter(x => x.name == u.sector.name).map(x => x.roles).flatten()
            if roles.len() == 0 { text(fill: mfg, "—") } else {
              stack(spacing: 6pt, ..roles.map(r => stack(spacing: 3pt, role-caption(r), names(cell(svc, ev, si, u.sector.name, r).people))))
            }
          }
          cells.push(table.cell(stroke: (top: row-top, left: 0.75pt + bd), { row-mark(name); body }))
        }
      }
    }
    block(stroke: 0.75pt + bd, radius: 6pt, clip: true, width: 100%, fill: white, spacing: 9pt,
      table(columns: columns, inset: (x: 6pt, y: 4.5pt), stroke: none, header, ..cells))
  }
}
