// El sistema abre Senda con una dirección:
//  - content:// o file:// → "Abrir con Senda" (Android) / "Abrir en Senda" (iOS)
//  - senda://dataUrl=… → "Compartir" desde otra app (Gaia, WhatsApp, Archivos), vía expo-share-intent
import { getShareExtensionKey } from 'expo-share-intent';

export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  try {
    if (path.includes(`dataUrl=${getShareExtensionKey()}`)) return '/importar?share=1';
    if (/^(content|file):\/\//i.test(path)) return `/importar?uri=${encodeURIComponent(path)}`;
  } catch {
    // seguir con la ruta normal
  }
  return path;
}
