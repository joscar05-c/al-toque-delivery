import { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useMemo, useRef } from 'react';
import MapView, { Marker, Polyline, PROVIDER_GOOGLE } from 'react-native-maps';
import { Pressable, Text, View } from 'react-native';

interface DriverTrackingMapProps {
  latitude: number;
  longitude: number;
  destinationLatitude?: number | null;
  destinationLongitude?: number | null;
  destinationLabel?: string | null;
}

const EARTH_RADIUS_KM = 6371;
/** Velocidad urbana promedio de motocicleta en casco urbano (~22 km/h). */
const URBAN_MOTO_SPEED_KMH = 22;

function haversineDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  return 2 * EARTH_RADIUS_KM * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function formatDistanceAndEta(distanceKm: number): {
  distanceText: string;
  etaText: string;
  isArriving: boolean;
} {
  const meters = Math.round(distanceKm * 1000);
  if (meters < 120) {
    return {
      distanceText: `${Math.max(meters, 10)} m`,
      etaText: 'Llegando a tu puerta',
      isArriving: true,
    };
  }

  const distanceText =
    meters < 1000 ? `${meters} m` : `${distanceKm.toFixed(1)} km`;
  // Factor 1.25 para aproximar calles urbanas respecto a línea recta
  const urbanKm = distanceKm * 1.25;
  const etaMinutes = Math.max(
    1,
    Math.round((urbanKm / URBAN_MOTO_SPEED_KMH) * 60),
  );

  return {
    distanceText,
    etaText: `~${etaMinutes} min`,
    isArriving: false,
  };
}

export function DriverTrackingMap({
  latitude,
  longitude,
  destinationLatitude,
  destinationLongitude,
  destinationLabel,
}: DriverTrackingMapProps) {
  const mapRef = useRef<MapView | null>(null);
  const hasFittedOnceRef = useRef(false);

  const hasDestination =
    typeof destinationLatitude === 'number' &&
    typeof destinationLongitude === 'number' &&
    Number.isFinite(destinationLatitude) &&
    Number.isFinite(destinationLongitude);

  const driverCoord = useMemo(
    () => ({ latitude, longitude }),
    [latitude, longitude],
  );

  const destinationCoord = useMemo(
    () =>
      hasDestination
        ? {
            latitude: destinationLatitude as number,
            longitude: destinationLongitude as number,
          }
        : null,
    [hasDestination, destinationLatitude, destinationLongitude],
  );

  const routeCoordinates = useMemo(
    () => (destinationCoord ? [driverCoord, destinationCoord] : []),
    [driverCoord, destinationCoord],
  );

  const distanceInfo = useMemo(() => {
    if (!destinationCoord) return null;
    const km = haversineDistanceKm(
      driverCoord.latitude,
      driverCoord.longitude,
      destinationCoord.latitude,
      destinationCoord.longitude,
    );
    return formatDistanceAndEta(km);
  }, [driverCoord, destinationCoord]);

  const fitCamera = useCallback(
    (animated = true) => {
      if (!mapRef.current) return;
      if (destinationCoord) {
        mapRef.current.fitToCoordinates([driverCoord, destinationCoord], {
          edgePadding: { top: 56, right: 56, bottom: 56, left: 56 },
          animated,
        });
      } else {
        mapRef.current.animateToRegion(
          {
            ...driverCoord,
            latitudeDelta: 0.008,
            longitudeDelta: 0.008,
          },
          animated ? 350 : 0,
        );
      }
    },
    [driverCoord, destinationCoord],
  );

  // Encuadra automáticamente al recibir el primer fix; después permite al usuario mover libremente el mapa
  // y usar el botón "Recentrar" cuando quiera volver a ver ambos marcadores.
  useEffect(() => {
    if (hasFittedOnceRef.current) return;
    const timer = setTimeout(() => {
      fitCamera(true);
      hasFittedOnceRef.current = true;
    }, 250);
    return () => clearTimeout(timer);
  }, [fitCamera]);

  return (
    <View>
      <View className="relative">
        <MapView
          ref={mapRef}
          provider={PROVIDER_GOOGLE}
          style={{ height: 260, width: '100%' }}
          initialRegion={{
            latitude,
            longitude,
            latitudeDelta: 0.01,
            longitudeDelta: 0.01,
          }}
          showsUserLocation={false}
          showsCompass
          toolbarEnabled={false}
        >
          {routeCoordinates.length === 2 && (
            <Polyline
              coordinates={routeCoordinates}
              strokeColor="#208AEF"
              strokeWidth={3.5}
              lineDashPattern={[8, 6]}
            />
          )}

          {destinationCoord && (
            <Marker
              coordinate={destinationCoord}
              title="Tu ubicación de entrega"
              description={destinationLabel ?? undefined}
            >
              <View className="h-10 w-10 items-center justify-center rounded-full border-2 border-white bg-emerald-600 shadow-md">
                <Ionicons name="home" size={19} color="#fff" />
              </View>
            </Marker>
          )}

          <Marker coordinate={driverCoord} title="Repartidor en camino">
            <View className="h-11 w-11 items-center justify-center rounded-full border-2 border-white bg-primary shadow-md">
              <Ionicons name="bicycle" size={23} color="#fff" />
            </View>
          </Marker>
        </MapView>

        {/* Botón flotante para recentrar cámara entre repartidor y destino */}
        <Pressable
          onPress={() => fitCamera(true)}
          accessibilityLabel="Recentrar mapa"
          className="absolute right-3 bottom-3 flex-row items-center gap-1.5 rounded-full border border-slate-200 bg-white/95 px-3 py-2 shadow-sm active:opacity-80"
        >
          <Ionicons name="locate" size={15} color="#208AEF" />
          <Text className="text-xs font-bold text-slate-700">Recentrar</Text>
        </Pressable>
      </View>

      {/* Barra inferior de estado en vivo: distancia y ETA aproximado */}
      <View className="flex-row items-center justify-between gap-3 border-t border-slate-100 bg-white px-4 py-3">
        <View className="flex-row items-center gap-2.5 flex-1">
          <View
            className={`h-2.5 w-2.5 rounded-full ${
              distanceInfo?.isArriving ? 'bg-emerald-500' : 'bg-primary'
            }`}
          />
          <View className="flex-1">
            <Text className="text-xs font-extrabold text-slate-900">
              {distanceInfo
                ? distanceInfo.isArriving
                  ? distanceInfo.etaText
                  : `En camino · Llega en ${distanceInfo.etaText}`
                : 'Repartidor en camino'}
            </Text>
            <Text className="text-[11px] text-slate-500" numberOfLines={1}>
              {distanceInfo
                ? `A ${distanceInfo.distanceText} de tu dirección`
                : 'Ubicación GPS actualizada en tiempo real'}
            </Text>
          </View>
        </View>

        {distanceInfo && (
          <View
            className={`rounded-full px-3 py-1 ${
              distanceInfo.isArriving ? 'bg-emerald-100' : 'bg-blue-50'
            }`}
          >
            <Text
              className={`text-xs font-extrabold ${
                distanceInfo.isArriving ? 'text-emerald-800' : 'text-blue-700'
              }`}
            >
              {distanceInfo.distanceText}
            </Text>
          </View>
        )}
      </View>
    </View>
  );
}
