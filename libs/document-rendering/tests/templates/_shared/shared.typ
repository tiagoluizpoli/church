// Render-service fixture: the module every template finds at ../_shared.
#let d = if "payload" in sys.inputs { json(bytes(sys.inputs.payload)) } else { json(sys.inputs.payload_file) }
#let greeting = "Módulo compartilhado"
