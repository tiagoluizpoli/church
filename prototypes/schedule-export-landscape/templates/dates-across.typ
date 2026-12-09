// PROTOTYPE, throwaway (#1499). Layout 1, Dates across (Datas nas colunas):
// every service in date order across the top (at most `max-cols` a table),
// Sector › Role down the left. A column heads with its date and whole time
// block; a block with several Shifts shows each under the same time tag.
// A cancelled service is one narrow red strip.
#import "common.typ": *
#show: setup

#let quiet = 0.5pt + mut
#let sector-edge = 0.9pt + bd
#let max-cols = 6
#let sectored = part.singleSector == none
#let roled = part.singleRole == none

// consecutive sittings, at most `max-cols` live ones a table
#let chunks = {
  let out = ()
  let cur = ()
  let live = 0
  for s in sittings {
    if s.cancelled == none and live == max-cols {
      out.push(cur)
      cur = ()
      live = 0
    }
    cur.push(s)
    if s.cancelled == none { live += 1 }
  }
  if cur.len() > 0 { out.push(cur) }
  out
}

#for sits in chunks {
  let secs = shape(sits.filter(s => s.cancelled == none))
  if secs.len() == 0 { continue }
  // `keep`: an empty 0pt column whose one cell spans a Sector's rows, so a
  // Sector never breaks across images and loses its name
  let keep = sectored and roled
  let lead = (if keep { (0pt,) } else { () }) + (if sectored or roled { (86pt,) } else { () })
  let columns = lead + sits.map(s => if s.cancelled != none { 40pt } else { 1fr })
  let rows = secs.map(sec => if roled { sec.roles.len() } else { 1 }).sum()
  let head(s) = if s.cancelled != none {
    table.cell(fill: des-bg, stroke: (left: sector-edge), inset: (x: 2pt, y: 3pt), align: center,
      text(weight: "bold", fill: des, { text(size: 6.5pt, upper(weekday(s.day))); linebreak(); text(size: 8pt, date(s.day)) }))
  } else {
    table.cell(fill: acc, stroke: (left: sector-edge), { when(s); linebreak(); when-detail(s) })
  }
  let header = table.header(repeat: true, ..lead.map(_ => table.cell(fill: acc, [])), ..sits.map(head))
  let cells = ()
  let first = true
  for (ki, sec) in secs.enumerate() {
    let roles = if roled { sec.roles } else { (none,) }
    for (ri, role) in roles.enumerate() {
      let top = if ki == 0 and ri == 0 { none } else if ri == 0 { sector-edge } else { quiet }
      if keep and ri == 0 { cells.push(table.cell(rowspan: roles.len(), inset: 0pt, stroke: (top: top), [])) }
      if sectored or roled {
        // Sector on its first Role's row, each Role under it, all in the Sector's tint
        cells.push(table.cell(fill: tint(sec.paletteIndex), stroke: (top: top), {
          if sectored and ri == 0 { text(weight: "bold", fill: colour(sec.paletteIndex), sec.name) }
          if sectored and ri == 0 and roled { linebreak() }
          if roled { role-caption(role) }
        }))
      }
      for s in sits {
        if s.cancelled != none {
          // upright, one word a line: sideways text would set the table's height
          if first {
            cells.push(table.cell(rowspan: rows, breakable: true, fill: des-bg, stroke: (left: sector-edge), inset: 2pt, align: center + horizon,
              { row-mark(s.day); text(size: 7.5pt, weight: "bold", fill: des, s.cancelled.split(" ").map(w => [#w]).join(linebreak())) }))
          }
          continue
        }
        cells.push(table.cell(stroke: (top: top, left: sector-edge), { row-mark(s.day); shift-names(s, sec.name, role) }))
      }
      first = false
    }
  }
  block(stroke: 0.75pt + bd, radius: 6pt, clip: true, width: 100%, fill: white, spacing: 9pt,
    table(columns: columns, inset: (x: 5pt, y: 3pt), stroke: none, header, ..cells))
}
