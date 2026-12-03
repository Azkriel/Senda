import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useEffect, useState } from 'react';
import { Alert, Image, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { CATEGORIES, type CategoryId } from '../lib/categories';
import { fmtUTM, toUTM } from '../lib/coords';
import { persistPhoto } from '../lib/files';
import { fmtCoord } from '../lib/geo';
import { useTheme } from './theme';

export type WaypointDraft = {
  id?: number; name: string; lat: number; lon: number; ele?: number | null;
  notes?: string | null; photo_uri?: string | null; category?: string | null;
};

type Props = {
  draft: WaypointDraft | null;
  onCancel: () => void;
  onSave: (d: WaypointDraft) => void;
  onDelete?: (id: number) => void;
};

export function WaypointEditor({ draft, onCancel, onSave, onDelete }: Props) {
  const { c, ui } = useTheme();
  const [name, setName] = useState('');
  const [notes, setNotes] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [cat, setCat] = useState<CategoryId>('generic');

  useEffect(() => {
    setName(draft?.name ?? '');
    setNotes(draft?.notes ?? '');
    setPhoto(draft?.photo_uri ?? null);
    setCat((draft?.category as CategoryId) ?? 'generic');
  }, [draft]);

  async function addPhoto(fromCamera: boolean) {
    const perm = fromCamera ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return Alert.alert('Permiso requerido', 'Activa el permiso en los ajustes del sistema.');
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: 'images', quality: 0.7 };
    const res = fromCamera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    if (!res.canceled && res.assets[0]) setPhoto(persistPhoto(res.assets[0].uri));
  }

  if (!draft) return null;
  const label = CATEGORIES.find((x) => x.id === cat)?.label ?? 'Waypoint';
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onCancel}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, justifyContent: 'center', backgroundColor: '#000a', padding: 16 }}>
        <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }} keyboardShouldPersistTaps="handled">
          <View style={[ui.card, { gap: 12 }]}>
            <View style={ui.row}>
              <View style={{ flex: 1 }}>
                <Text style={ui.h2}>{draft.id ? 'Editar waypoint' : 'Nuevo waypoint'}</Text>
                <Text style={[ui.muted, ui.num]}>
                  {fmtCoord(draft.lat, draft.lon)}{draft.ele != null ? ` · ${Math.round(draft.ele)} m` : ''}
                </Text>
                <Text style={[ui.muted, ui.num]}>UTM {fmtUTM(toUTM(draft.lat, draft.lon))}</Text>
              </View>
              <Pressable onPress={onCancel} hitSlop={8} style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: c.surfaceAlt, alignItems: 'center', justifyContent: 'center' }} accessibilityLabel="Cerrar">
                <Ionicons name="close" size={22} color={c.text} />
              </Pressable>
            </View>

            <Text style={ui.label}>Categoría</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {CATEGORIES.map((k) => {
                const on = k.id === cat;
                return (
                  <Pressable
                    key={k.id}
                    onPress={() => setCat(k.id)}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: on }}
                    style={{
                      width: '31%', minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, borderRadius: 12,
                      borderWidth: on ? 2 : 1, borderColor: on ? k.color : c.border, backgroundColor: on ? c.surfaceAlt : c.surface,
                    }}
                  >
                    <Ionicons name={k.icon} size={18} color={k.color} />
                    <Text style={{ color: c.text, fontWeight: on ? '800' : '600', fontSize: 13, flexShrink: 1 }} numberOfLines={1}>{k.label}</Text>
                  </Pressable>
                );
              })}
            </View>

            <TextInput style={ui.input} placeholder={`Nombre (ej. ${label === 'Otro' ? 'Cruce del estero' : label + ' …'})`} placeholderTextColor={c.muted} value={name} onChangeText={setName} />
            <TextInput style={[ui.input, { minHeight: 72, textAlignVertical: 'top' }]} placeholder="Notas: estado del sendero, agua, viento…" placeholderTextColor={c.muted} value={notes} onChangeText={setNotes} multiline />
            {photo ? (
              <View>
                <Image source={{ uri: photo }} style={{ width: '100%', height: 160, borderRadius: 12 }} />
                <Pressable onPress={() => setPhoto(null)} style={{ position: 'absolute', top: 8, right: 8, backgroundColor: '#000a', borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6 }}>
                  <Text style={{ color: '#fff', fontWeight: '700' }}>Quitar foto</Text>
                </Pressable>
              </View>
            ) : null}
            <View style={ui.row}>
              <Pressable style={[ui.btnGhost, { flex: 1, flexDirection: 'row', gap: 6 }]} onPress={() => addPhoto(true)}>
                <Ionicons name="camera" size={18} color={c.text} /><Text style={ui.btnGhostText}>Cámara</Text>
              </Pressable>
              <Pressable style={[ui.btnGhost, { flex: 1, flexDirection: 'row', gap: 6 }]} onPress={() => addPhoto(false)}>
                <Ionicons name="images" size={18} color={c.text} /><Text style={ui.btnGhostText}>Galería</Text>
              </Pressable>
            </View>
            <View style={ui.row}>
              {draft.id && onDelete ? (
                <Pressable style={[ui.btnGhost, { flex: 1, borderColor: c.danger }]} onPress={() => onDelete(draft.id!)}>
                  <Text style={[ui.btnGhostText, { color: c.danger }]}>Eliminar</Text>
                </Pressable>
              ) : (
                <Pressable style={[ui.btnGhost, { flex: 1 }]} onPress={onCancel}><Text style={ui.btnGhostText}>Cancelar</Text></Pressable>
              )}
              <Pressable
                style={[ui.btn, { flex: 1 }]}
                onPress={() => onSave({ ...draft, name: name.trim() || label, notes: notes.trim() || null, photo_uri: photo, category: cat })}
              >
                <Text style={ui.btnText}>Guardar</Text>
              </Pressable>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}
