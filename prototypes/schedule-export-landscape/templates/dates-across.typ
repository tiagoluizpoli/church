// PROTOTYPE, throwaway (#1499). Layout 1, Dates across (Datas nas colunas):
// one block per service; Sector › Role › names down the left, dates across,
// Shifts as time bands; a cancelled date is one red column.
#import "common.typ": *
#show: setup

#let quiet = 0.5pt + mut
#let sector-edge = 0.9pt + bd
#let edge = 1.6pt + pri

#for svc in services {
  let multi = svc.shifts.len() > 1
  let sectored = part.singleSector == none
  let roled = part.singleRole == none
  let lead = (if multi { (30pt,) } else { () }) + (if sectored { (112pt,) } else { () }) + (if roled { (84pt,) } else { () })
  let columns = lead + (1fr,) * svc.events.len()
  let cols = columns.len()
  let rows = svc.shifts.map(s => s.sectors.map(sec => if roled { sec.roles.len() } else { 1 }).sum()).sum()
  let head-date(ev) = table.cell(fill: if ev.cancelled { des-bg } else { acc }, stroke: (left: sector-edge), {
    text(size: 9.5pt, weight: "bold", fill: if ev.cancelled { des } else { mfg }, upper(weekday(ev.startDay)))
    h(4pt)
    text(size: 13pt, weight: "bold", fill: if ev.cancelled { des } else { fg }, date(ev.startDay))
  })
  let header = table.header(repeat: true,
    table.cell(colspan: cols, fill: pri, inset: (x: 9pt, y: 6pt), bar(svc.name)),
    ..lead.map(_ => table.cell(fill: acc, [])),
    ..svc.events.map(head-date),
  )
  let cells = ()
  let row = 0
  for (si, s) in svc.shifts.enumerate() {
    let shift-rows = s.sectors.map(sec => if roled { sec.roles.len() } else { 1 }).sum()
    for (ki, sec) in s.sectors.enumerate() {
      let roles = if roled { sec.roles } else { (none,) }
      for (ri, role) in roles.enumerate() {
        let top = if ki == 0 and ri == 0 { if si > 0 { edge } else { none } } else if ri == 0 { sector-edge } else { quiet }
        if multi and ki == 0 and ri == 0 {
          cells.push(table.cell(rowspan: shift-rows, breakable: true, fill: pri, stroke: (top: top), align: center + horizon,
            rotate(-90deg, reflow: true, text(size: 11pt, weight: "bold", fill: on-pri, shift-label(s.shift)))))
        }
        if sectored and ri == 0 {
          cells.push(table.cell(rowspan: roles.len(), fill: tint(sec.paletteIndex), stroke: (top: top),
            text(weight: "bold", fill: colour(sec.paletteIndex), sec.name)))
        }
        if roled { cells.push(table.cell(stroke: (top: top), role-caption(role))) }
        for ev in svc.events {
          let c = cell(svc, ev, si, sec.name, role)
          if "cancelled" in c {
            if ev.cancelled {
              if row == 0 {
                cells.push(table.cell(rowspan: rows, breakable: true, fill: des-bg, stroke: (left: sector-edge), align: center + horizon,
                  { row-mark(svc.name); text(size: 12pt, weight: "bold", fill: des, c.cancelled) }))
              }
            } else {
              cells.push(table.cell(fill: des-bg, stroke: (top: top, left: sector-edge), { row-mark(svc.name); text(weight: "bold", fill: des, c.cancelled) }))
            }
            continue
          }
          cells.push(table.cell(stroke: (top: top, left: sector-edge), { row-mark(svc.name); if c.people.len() == 0 { text(fill: mfg, "—") } else { names(c.people) } }))
        }
        row += 1
      }
    }
  }
  block(stroke: 0.75pt + bd, radius: 6pt, clip: true, width: 100%, fill: white,
    table(columns: columns, inset: (x: 6pt, y: 4.5pt), stroke: none, header, ..cells))
  v(6pt)
}
