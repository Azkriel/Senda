# Parche para expo-modules-jsi 58.0.23 con Swift 6.2.3+ (Xcode 26.2/26.3):
# "sending 'slot' risks causing data races" en JavaScriptObject.swift.
# Envuelve el puntero en un tipo @unchecked Sendable antes de pasarlo al closure aislado.
import pathlib, sys
p = pathlib.Path("node_modules/expo-modules-jsi/apple/Sources/ExpoModulesJSI/Runtime/Values/JavaScriptObject.swift")
s = p.read_text()
viejo = "        try encode(JavaScriptValue.Slot(slot), runtime)"
if viejo not in s:
    print("parche: patrón no encontrado, no se aplica"); sys.exit(0)
s = s.replace("    nonisolated(unsafe) let slot = buffer.baseAddress!",
              "    nonisolated(unsafe) let slot = buffer.baseAddress!\n    let slotEnviable = _SendaSlotEnviable(p: slot)", 1)
s = s.replace(viejo, "        try encode(JavaScriptValue.Slot(slotEnviable.p), runtime)", 1)
s += "\n\nprivate struct _SendaSlotEnviable<P>: @unchecked Sendable { let p: P }\n"
p.write_text(s)
print("parche aplicado")
