// Ruta /emergencia (por si un enlace o notificación la abre). El botón SOS usa la ventana global (lib/sos.ts).
import { router } from 'expo-router';
import EmergencyView from '../components/EmergencyView';

export default function Emergencia() {
  return <EmergencyView onClose={() => (router.canGoBack() ? router.back() : router.replace('/'))} />;
}
