// Render-service fixture: a template that imports the shared module.
#import "../_shared/shared.typ": d, greeting
#set page(width: 120mm, height: auto, margin: 8mm)
#set text(font: "Atkinson Hyperlegible", size: 11pt, lang: "pt")
#greeting · #d.title
#if "logo" in sys.inputs { image(sys.inputs.logo, width: 12mm) }
