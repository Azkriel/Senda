// Ubicación + flecha híbrida para la pantalla del mapa (primer plano).
// La grabación en segundo plano sigue en recording.ts; esto solo dibuja.
import * as Location from 'expo-location';
import { useEffect, useRef, useState } from 'react';
import { haversine, type Pt } from './geo';
import { courseFrom, initialHeading, nextHeading, type HeadingState } from './heading';

export type UserFix = Pt & { accuracy: number | null; speed: number | null; at: number };

export function useUserHeading(enabled: boolean) {
  const [fix, setFix] = useState<UserFix | null>(null);
  const [heading, setHeading] = useState<HeadingState>(initialHeading);
  const recent = useRef<Pt[]>([]);
  const last = useRef<UserFix | null>(null);
  const compass = useRef<{ deg: number; acc: number } | null>(null);
  const state = useRef<HeadingState>(initialHeading());

  useEffect(() => {
    if (!enabled) return;
    let posSub: Location.LocationSubscription | null = null;
    let headSub: Location.LocationSubscription | null = null;
    let alive = true;

    (async () => {
      posSub = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.BestForNavigation, timeInterval: 1000, distanceInterval: 1 },
        (l) => {
          const p: Pt = { lat: l.coords.latitude, lon: l.coords.longitude, ele: l.coords.altitude, ts: l.timestamp };
          const prev = last.current;
          // Algunos Android entregan speed = -1 o null: se calcula con el punto anterior.
          let speed = l.coords.speed != null && l.coords.speed >= 0 ? l.coords.speed : null;
          if (speed == null && prev && l.timestamp > prev.at) speed = haversine(prev, p) / ((l.timestamp - prev.at) / 1000);
          const f: UserFix = { ...p, accuracy: l.coords.accuracy ?? null, speed, at: l.timestamp };
          if ((f.accuracy ?? 0) <= 35) {
            recent.current = [...recent.current.slice(-29), p];
          }
          last.current = f;
          if (alive) setFix(f);
        },
      );
      headSub = await Location.watchHeadingAsync((h) => {
        const deg = h.trueHeading >= 0 ? h.trueHeading : h.magHeading; // norte verdadero si está disponible
        compass.current = { deg, acc: h.accuracy };
      });
    })().catch(() => {});

    const tick = setInterval(() => {
      const f = last.current;
      state.current = nextHeading(state.current, {
        now: Date.now(),
        lastFixAt: f?.at ?? null,
        speed: f?.speed ?? null,
        accuracy: f?.accuracy ?? null,
        course: courseFrom(recent.current),
        compass: compass.current?.deg ?? null,
        compassAccuracy: compass.current?.acc ?? null,
      });
      if (alive) setHeading(state.current);
    }, 400);

    return () => {
      alive = false;
      clearInterval(tick);
      posSub?.remove();
      headSub?.remove();
    };
  }, [enabled]);

  return { fix, heading };
}

/** Polígono de un círculo en metros (precisión del GPS). */
export function circlePolygon(c: Pt, radiusM: number, steps = 40): GeoJSON.Polygon {
  const ring: [number, number][] = [];
  const dLat = radiusM / 111195;
  const dLon = dLat / Math.cos((c.lat * Math.PI) / 180);
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * 2 * Math.PI;
    ring.push([c.lon + Math.sin(a) * dLon, c.lat + Math.cos(a) * dLat]);
  }
  return { type: 'Polygon', coordinates: [ring] };
}

/** Cono (sector) apuntando a `bearing`, de ancho `widthDeg`. */
export function conePolygon(c: Pt, bearing: number, widthDeg: number, radiusM: number, steps = 16): GeoJSON.Polygon {
  const ring: [number, number][] = [[c.lon, c.lat]];
  const dLat = radiusM / 111195;
  const dLon = dLat / Math.cos((c.lat * Math.PI) / 180);
  for (let i = 0; i <= steps; i++) {
    const a = ((bearing - widthDeg / 2 + (widthDeg * i) / steps) * Math.PI) / 180;
    ring.push([c.lon + Math.sin(a) * dLon, c.lat + Math.cos(a) * dLat]);
  }
  ring.push([c.lon, c.lat]);
  return { type: 'Polygon', coordinates: [ring] };
}

/** Metros por píxel en la latitud dada (para que el cono mida ~60 px en pantalla). */
export function metersPerPixel(lat: number, zoom: number) {
  return (156543.03392 * Math.cos((lat * Math.PI) / 180)) / 2 ** zoom / 2; // tiles de 512 px
}
