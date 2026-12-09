// PROTOTYPE, throwaway (#1499). Layout 1, Dates across (Datas nas colunas):
// one block per service; Sector › Role › names down the left, dates across,
// each Shift under its own time bar, repeated on a new page; a cancelled date is one narrow red strip. Sector and
// Role share one narrow column, so the dates get the width.
#import "common.typ": *
#show: setup

#let quiet = 0.5pt + mut
#let sector-edge = 0.9pt + bd
#let edge = 1.6pt + pri
// PROTOTYPE: the Shift separator's look, picked with --input shiftStyle (bar, tab, heading, band)
#let shift-style = sys.inputs.at("shiftStyle", default: "bar")
#let gap = 7pt + oklch(99.2%, 0.002, 220deg)
#let shift-row(s, cols, si) = {
  let label = shift-label(s)
  if shift-style == "tab" {
    // a firm accent rule across the table, the time in a tab hanging from it
    table.cell(colspan: cols, inset: (x: 0pt, top: 0pt, bottom: 3pt), stroke: (top: if si > 0 { (2.5pt + pri) } else { 1.2pt + pri }),
      box(fill: pri, inset: (x: 8pt, y: 3pt), radius: (bottom-right: 5pt), text(weight: "bold", fill: on-pri, label)))
  } else if shift-style == "heading" {
    // breathing room, then the time as a small heading over a thin accent line
    table.cell(colspan: cols, inset: (x: 9pt, top: 6pt, bottom: 4pt), stroke: (top: if si > 0 { gap } else { none }, bottom: 1.2pt + pri),
      text(size: 9pt, weight: "bold", fill: pri, label))
  } else if shift-style == "band" {
    // a mid-tone bar under the service bar: service > Shift > Sector
    table.cell(colspan: cols, fill: color.mix((pri, 72%), (white, 28%)), inset: (x: 9pt, y: 3.5pt), stroke: (top: if si > 0 { gap } else { none }),
      text(weight: "bold", fill: on-pri, label))
  } else {
    table.cell(colspan: cols, fill: shift-fill, stroke: (top: if si > 0 { edge } else { none }), inset: (x: 9pt, y: 4pt), shift-text(s))
  }
}

#for svc in services {
  let multi = svc.shifts.len() > 1
  let sectored = part.singleSector == none
  let roled = part.singleRole == none
  // Few dates leave width to spare: Sector and Role get a column each, one
  // line a row. Otherwise they share one narrow column and the dates get the width.
  let split = sectored and roled and svc.events.len() <= 2
  // `keep`: an empty 0pt column whose one cell spans a Sector's rows, so a
  // Sector never breaks across images and loses its name
  let keep = not split and sectored and roled
  let lead = (if keep { (0pt,) } else { () }) + (if split { (112pt, 84pt) } else if sectored or roled { (92pt,) } else { () })
  let columns = lead + svc.events.map(ev => if ev.cancelled { 48pt } else { 1fr })
  let cols = columns.len()
  let rows = svc.shifts.map(s => s.sectors.map(sec => if roled { sec.roles.len() } else { 1 }).sum()).sum()
  let head-date(ev) = if ev.cancelled {
    table.cell(fill: des-bg, stroke: (left: sector-edge), inset: (x: 2pt, y: 4.5pt), align: center,
      text(weight: "bold", fill: des, { text(size: 6pt, upper(weekday(ev.startDay))); linebreak(); text(size: 7.5pt, date(ev.startDay)) }))
  } else { table.cell(fill: acc, stroke: (left: sector-edge), {
    text(size: 6.5pt, weight: "bold", fill: if ev.cancelled { des } else { mfg }, upper(weekday(ev.startDay)))
    h(4pt)
    text(size: 10pt, weight: "bold", fill: if ev.cancelled { des } else { fg }, date(ev.startDay))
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
          cells.push(table.header(level: 2, repeat: true, shift-row(s.shift, cols, si)))
        }
        if keep and ri == 0 { cells.push(table.cell(rowspan: roles.len(), inset: 0pt, stroke: (top: top), [])) }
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
              // one strip per Shift: a Shift's time bar cuts across it
              if ki == 0 and ri == 0 {
                cells.push(table.cell(rowspan: shift-rows, breakable: true, fill: des-bg, stroke: (left: sector-edge), inset: 2pt, align: center + horizon,
                  // upright, one word a line: sideways text would set the block's height
                  { row-mark(svc.name); text(size: 7.5pt, weight: "bold", fill: des, c.cancelled.split(" ").map(w => [#w]).join(linebreak())) }))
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
    table(columns: columns, inset: (x: 6pt, y: 3pt), stroke: none, header, ..cells))
}
