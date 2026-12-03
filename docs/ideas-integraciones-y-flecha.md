# Senda — lluvia de ideas: integraciones y flecha de navegación
_1 de diciembre de 2026_

## 1. Flecha de ubicación (sugerencia de tu pareja)

**Decisión propuesta: flecha híbrida, propia, no la de MapLibre.**

| Situación | Fuente de dirección | Cómo se ve |
|---|---|---|
| En movimiento (≥ 0,8 m/s, precisión GPS ≤ 20 m) | Rumbo GPS (course), calculado entre puntos separados ≥ 10–15 m y suavizado | Flecha sólida (punta de flecha) |
| Detenido o muy lento (trepando, mirando el mapa) | Brújula del teléfono (heading verdadero) | Punto con cono; el ancho del cono = precisión de la brújula |
| Sin dato fresco (> 10 s) | — | Flecha gris |

Por qué:
- Las brújulas de los teléfonos son poco fiables (metal, fundas magnéticas, calibración); es la queja más repetida en foros de Gaia, Garmin Explore y Google Maps.
- Los relojes (Suunto) hacen exactamente esto: rumbo GPS en movimiento, brújula cuando estás quieto o lento.
- Gaia separa "modo brújula" y "modo rumbo (course)" y la gente se confunde: mejor que la app elija sola y muestre con la forma cuál está usando.
- En MapLibre RN el modo `course` solo existe en Android; en iOS se comporta como `heading`. Con un marcador propio (capa GeoJSON con ícono de flecha rotado) el comportamiento es igual en ambos.

Detalles:
- Histéresis: cambiar a brújula después de ~5 s bajo el umbral, para que no parpadee.
- Rumbo verdadero (no magnético): en Chile central la declinación es de varios grados y aumenta hacia el sur.
- Aviso de calibración (mover en forma de 8) cuando la precisión de la brújula es baja.
- Orientación del mapa: botón con 3 estados — libre → seguir (norte arriba) → seguir con rumbo arriba.
- Mostrar el rumbo en grados y el punto cardinal en el panel de grabación (útil para seguir una indicación tipo "rumbo 240°").

## 2. Integraciones, por prioridad

### A. Seguridad (lo que más pide la gente)
1. **Compartir en vivo** por link web (sin que el otro instale nada).
2. **Hora de regreso**: si no marcas "llegué" a tiempo, avisa a tus contactos con tu último punto.
3. **Último punto con batería baja**: envía la ubicación automáticamente antes de que el teléfono se apague.
4. **Pantalla de emergencia**: coordenadas en grados y UTM para dictarlas al rescate, números de emergencia, y Socorro Andino.

### B. Navegación que falta en Gaia (quejas reales)
5. **Distancia restante** en la ruta y **tu posición en el perfil de elevación**.
6. **Alerta de fuera de ruta** (vibración).
7. **Modo ahorro de batería**: frecuencia de GPS configurable.

### C. Ecosistema deportivo
8. **Relojes**: enviar rutas a Garmin, COROS y Suunto. Empezar con exportación GPX/FIT; después las APIs oficiales (requieren aprobación de cada marca).
9. **Strava** y **Health Connect / Apple Salud**: subir las actividades.
10. **Importar desde Wikiloc**: es la plataforma dominante en Chile; aceptar el GPX descargado o compartido.

### D. Chile (el diferenciador)
11. **CONAF – Pases Parques**: al tocar un parque, mostrar si exige reserva y el enlace a pasesparques.cl. No hay API pública: sería enlace, no compra dentro de la app.
12. **Incendios**: alertas de SENAPRED/CONAF y focos satelitales (NASA FIRMS) como capa y aviso si tu ruta cruza una zona con alerta.
13. **Clima de montaña**: pronóstico por punto y altura (Open-Meteo) y estaciones reales de la DMC (API con registro y token).
14. **DIFROL**: si la ruta toca zona fronteriza, avisar del permiso y enlazar el trámite (aplica a residentes en el extranjero y operadores turísticos).
15. **Andeshandbook**: la base más completa de cerros y rutas andinas; no tiene API pública, así que sería una alianza (enlazar fichas de cumbres, libro de cumbre).

### E. Más adelante
16. Realidad aumentada para identificar cerros (aquí podría entrar Niantic).
17. Mensajería satelital (Garmin inReach, SOS satelital del teléfono).

## 3. Siguiente paso sugerido
Implementar la flecha híbrida + distancia restante + perfil con posición, y actualizar la vista previa.
