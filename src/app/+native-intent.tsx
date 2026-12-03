// Cuando el sistema abre Senda con un archivo ("Abrir con" en Android, "Abrir en Senda" en iOS),
// llega una dirección content:// o file://. Se manda a la pantalla de importación.
export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  try {
    if (/^(content|file):\/\//i.test(path)) return `/importar?uri=${encodeURIComponent(path)}`;
  } catch {
    // seguir con la ruta normal
  }
  return path;
}
