// La ventana de emergencia se abre desde cualquier pantalla sin pasar por la navegación:
// un botón SOS no puede depender de que una ruta cargue bien.
import { useSyncExternalStore } from 'react';

let open = false;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

export function openSos() {
  open = true;
  emit();
}
export function closeSos() {
  open = false;
  emit();
}
export function useSosOpen(): boolean {
  return useSyncExternalStore(
    (f) => (subs.add(f), () => subs.delete(f)),
    () => open,
    () => open,
  );
}
