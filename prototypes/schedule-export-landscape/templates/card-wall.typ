// PROTOTYPE, throwaway (#1499). Layout 3, Card wall: one card per service and
// date, packed in columns on a landscape page (4 across for a one-Sector
// Ministry, 3 otherwise), reading down each column. A card taller than a page
// breaks between its Sectors.
#import "common.typ": *
#show: setup

#let quiet = 0.5pt + mut
#let across = if part.singleSector == none { 3 } else { 4 }
#let gutter = 9pt

#let card(svc, ev) = {
  let multi = svc.shifts.len() > 1
  let rows = ()
  let b = if not ev.cancelled { ev.timeBlocks.at(svc.bi) }
  if ev.cancelled or b.cancelled {
    rows.push(block(width: 100%, fill: des-bg, inset: 8pt, align(center, text(size: 12pt, weight: "bold", fill: des, if ev.cancelled { t.noService } else { t.cancelled }))))
  } else {
    for (si, s) in b.shifts.enumerate() {
      let secs = s.sectors.map(sec => {
        let roles = sec.people.map(p => p.role).dedup()
        let body = ()
        if part.singleSector == none {
          body.push(block(width: 100%, fill: tint(sec.paletteIndex), inset: (x: 6pt, y: 3pt), text(weight: "bold", fill: colour(sec.paletteIndex), sec.name)))
        }
        body.push(pad(x: 6pt, if part.singleRole != none { names(sec.people) } else {
          stack(spacing: 5pt, ..roles.map(r => stack(spacing: 2.5pt, role-caption(r), names(sec.people.filter(p => p.role == r)))))
        }))
        stack(spacing: 4pt, ..body)
      })
      let content = stack(spacing: 7pt, ..secs)
      rows.push(if multi {
        grid(columns: (24pt, 1fr), column-gutter: 0pt,
          grid.cell(fill: pri, align: center + horizon, inset: 3pt, rotate(-90deg, reflow: true, text(size: 10.5pt, weight: "bold", fill: on-pri, shift-label(s)))),
          pad(y: 6pt, content))
      } else { pad(y: 6pt, content) })
    }
  }
  let when = {
    text(size: 9.5pt, weight: "bold", fill: if ev.cancelled { des } else { mfg }, upper(weekday(ev.startDay)))
    h(4pt)
    text(size: 13pt, weight: "bold", fill: if ev.cancelled { des } else { fg }, date(ev.startDay))
    h(1fr)
    text(size: 10.5pt, weight: "bold", fill: pri, svc.name.split(" · ").last())
  }
  row-mark(svc.name)
  stack(
    block(width: 100%, fill: acc, inset: (x: 7pt, y: 5pt), stroke: (bottom: 0.75pt + bd), when),
    ..rows.enumerate().map(((i, r)) => if i == 0 { (r,) } else { (line(length: 100%, stroke: 1.6pt + pri), r) }).flatten(),
  )
}

#let col-width = (usable-width - (across - 1) * gutter) / across

// Each group's cards under one bar; services in the order the leader reads them.
#for g in services.map(s => s.group).dedup() {
  let svcs = services.filter(s => s.group == g)
  let name = g
  block(width: 100%, fill: pri, radius: 6pt, inset: (x: 9pt, y: 6pt), sticky: true, bar(name))
  columns(across, gutter: gutter, context {
    for svc in svcs {
      for ev in svc.events {
        let c = block(width: 100%, stroke: 0.75pt + bd, radius: 6pt, clip: true, fill: white, card(svc, ev))
        let h = measure(block(width: col-width, c)).height
        block(width: 100%, breakable: h > usable-height - 40pt, below: 8pt, c)
      }
    }
  })
  v(4pt)
}
