// Ventana de emergencia por encima de todo. Si algo falla al mostrarla, igual quedan
// los botones para llamar (versión mínima, sin GPS ni base de datos).
import { Component, type ReactNode } from 'react';
import { Linking, Modal, Pressable, ScrollView, Text } from 'react-native';
import { closeSos, useSosOpen } from '../lib/sos';
import EmergencyView from './EmergencyView';
import { EMERGENCY as E } from './theme';

class Guard extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <ScrollView style={{ flex: 1, backgroundColor: E.bg }} contentContainerStyle={{ padding: 24, paddingTop: 56, gap: 12 }}>
        <Text style={{ color: '#fff', fontSize: 28, fontWeight: '800' }}>Emergencia</Text>
        {[['136', 'Socorro Andino'], ['133', 'Carabineros'], ['131', 'SAMU']].map(([n, who]) => (
          <Pressable key={n} onPress={() => Linking.openURL(`tel:${n}`)} style={{ backgroundColor: E.call, borderRadius: 16, padding: 18, minHeight: 64 }}>
            <Text style={{ color: '#fff', fontSize: 26, fontWeight: '900' }}>{n} · {who}</Text>
          </Pressable>
        ))}
        <Pressable onPress={closeSos} style={{ padding: 16 }}>
          <Text style={{ color: E.link, fontSize: 16 }}>Cerrar</Text>
        </Pressable>
      </ScrollView>
    );
  }
}

export default function SosModal() {
  const open = useSosOpen();
  return (
    <Modal visible={open} animationType="slide" onRequestClose={closeSos} statusBarTranslucent>
      {open ? (
        <Guard>
          <EmergencyView onClose={closeSos} />
        </Guard>
      ) : null}
    </Modal>
  );
}
