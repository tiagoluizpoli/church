// PROTOTYPE, throwaway (#1499). Layout 1, Dates across (Datas nas colunas):
// one block per service; Sector › Role › names down the left, dates across,
// Shifts as time bands; a cancelled date is one narrow red strip. Sector and
// Role share one narrow column, so the dates get the width.
#import "common.typ": *
#show: setup

#let quiet = 0.5pt + mut
#let sector-edge = 0.9pt + bd
#let edge = 1.6pt + pri

#for svc in services {
  let multi = svc.shifts.len() > 1
  let sectored = part.singleSector == none
  let roled = part.singleRole == none
  // Few dates leave width to spare: Sector and Role get a column each, one
  // line a row. Otherwise they share one narrow column and the dates get the width.
  let split = sectored and roled and svc.events.len() <= 2
  let lead = (if multi { (30pt,) } else { () }) + (if split { (112pt, 84pt) } else if sectored or roled { (92pt,) } else { () })
  let columns = lead + svc.events.map(ev => if ev.cancelled { 48pt } else { 1fr })
  let cols = columns.len()
  let rows = svc.shifts.map(s => s.sectors.map(sec => if roled { sec.roles.len() } else { 1 }).sum()).sum()
  let head-date(ev) = if ev.cancelled {
    table.cell(fill: des-bg, stroke: (left: sector-edge), inset: (x: 2pt, y: 4.5pt), align: center,
      text(weight: "bold", fill: des, { text(size: 9pt, upper(weekday(ev.startDay))); linebreak(); text(size: 10.5pt, date(ev.startDay)) }))
  } else { table.cell(fill: acc, stroke: (left: sector-edge), {
    text(size: 9.5pt, weight: "bold", fill: if ev.cancelled { des } else { mfg }, upper(weekday(ev.startDay)))
    h(4pt)
    text(size: 13pt, weight: "bold", fill: if ev.cancelled { des } else { fg }, date(ev.startDay))
  }) }
  let header = table.header(repeat: true,
    table.cell(colspan: cols, fill: pri, inset: (x: 9pt, y: 6pt), bar(svc.name)),
    // a special Event's block already names its date in the bar
    ..if not svc.special { lead.map(_ => table.cell(fill: acc, [])) + svc.events.map(head-date) },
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
        if split {
          if ri == 0 {
            cells.push(table.cell(rowspan: roles.len(), fill: tint(sec.paletteIndex), stroke: (top: top),
              text(weight: "bold", fill: colour(sec.paletteIndex), sec.name)))
          }
          cells.push(table.cell(stroke: (top: top), role-caption(role)))
        } else if sectored or roled {
          // Sector on its first Role's row, each Role under it, all in the Sector's tint
          cells.push(table.cell(fill: tint(sec.paletteIndex), stroke: (top: top), {
            if sectored and ri == 0 { text(weight: "bold", fill: colour(sec.paletteIndex), sec.name) }
            if sectored and ri == 0 and roled { linebreak() }
            if roled { role-caption(role) }
          }))
        }
        for ev in svc.events {
          let c = cell(svc, ev, si, sec.name, role)
          if "cancelled" in c {
            if ev.cancelled {
              if row == 0 {
                cells.push(table.cell(rowspan: rows, breakable: true, fill: des-bg, stroke: (left: sector-edge), inset: 2pt, align: center + horizon,
                  // upright, one word a line: sideways text would set the block's height
                  { row-mark(svc.name); text(size: 10.5pt, weight: "bold", fill: des, c.cancelled.split(" ").map(w => [#w]).join(linebreak())) }))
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
  block(stroke: 0.75pt + bd, radius: 6pt, clip: true, width: 100%, fill: white, spacing: 9pt,
    table(columns: columns, inset: (x: 6pt, y: 4.5pt), stroke: none, header, ..cells))
}
