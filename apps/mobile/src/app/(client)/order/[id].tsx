import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { Redirect, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { OrderStatusBadge } from '@/components/OrderStatusBadge';
import { DriverTrackingMap } from '@/components/DriverTrackingMap';
import { callPhoneNumber } from '@/lib/contact';
import { formatDateTime, formatPrice } from '@/lib/format';
import {
  fetchOrderDetail,
  fetchOrderDriverContact,
  type OrderDriverContact,
  type OrderFullDetail,
} from '@/lib/orders';
import {
  computeDimensionAverages,
  fetchOrderReview,
  type OrderReviewRecord,
} from '@/lib/survey';
import { supabase } from '@/lib/supabase';
import type { Order, OrderPayment, OrderStatus } from '@delivery/shared';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

// Timeline de 6 pasos en vivo (incluye 'ready'; 'cancelled' se maneja aparte).
const STEPS: { key: OrderStatus; label: string; icon: IconName }[] = [
  { key: 'pending', label: 'Pedido recibido', icon: 'receipt-outline' },
  { key: 'accepted', label: 'Aceptado por el restaurante', icon: 'checkmark-circle-outline' },
  { key: 'preparing', label: 'Preparando tu pedido', icon: 'flame-outline' },
  { key: 'ready', label: 'Listo en tienda', icon: 'bag-check-outline' },
  { key: 'picked_up', label: 'Repartidor en camino', icon: 'bicycle-outline' },
  { key: 'delivered', label: 'Entregado', icon: 'home-outline' },
];

const STEP_INDEX: Record<OrderStatus, number> = {
  pending: 0,
  accepted: 1,
  preparing: 2,
  ready: 3,
  picked_up: 4,
  delivered: 5,
  cancelled: -1,
};

/** Detalle del pedido: timeline en vivo + items + desglose de pago. */
export default function OrderDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();

  const [detail, setDetail] = useState<OrderFullDetail | null>(null);
  const [driverContact, setDriverContact] = useState<OrderDriverContact | null>(null);
  const [orderReview, setOrderReview] = useState<OrderReviewRecord | null>(null);
  const [isCheckingReview, setIsCheckingReview] = useState(false);
  const [showSurveyModal, setShowSurveyModal] = useState(false);
  const prevStatusRef = useRef<OrderStatus | null>(null);
  const promptedRef = useRef(false);
  const [driverCoords, setDriverCoords] = useState<{
    driverId: string;
    latitude: number;
    longitude: number;
  } | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Recarga si ya existe encuesta al enfocar la pantalla (actualiza sin F5 tras enviar).
  useFocusEffect(
    useCallback(() => {
      if (!id) return;
      let cancelled = false;
      setIsCheckingReview(true);

      fetchOrderReview(id)
        .then((review) => {
          if (!cancelled) setOrderReview(review);
        })
        .catch(() => {})
        .finally(() => {
          if (!cancelled) setIsCheckingReview(false);
        });

      return () => {
        cancelled = true;
      };
    }, [id]),
  );

  // Invitación automática cuando el pedido pasa en vivo a 'delivered' sin encuesta previa.
  useEffect(() => {
    const status = detail?.order.status ?? null;
    if (!status) return;

    const prevStatus = prevStatusRef.current;
    prevStatusRef.current = status;

    if (
      prevStatus !== null &&
      prevStatus !== 'delivered' &&
      status === 'delivered' &&
      !orderReview &&
      !promptedRef.current
    ) {
      promptedRef.current = true;
      setShowSurveyModal(true);
    }
  }, [detail?.order.status, orderReview]);

  // Carga inicial: pedido + items + pago.
  useEffect(() => {
    let cancelled = false;
    if (!id) return;

    fetchOrderDetail(id)
      .then((data) => {
        if (cancelled) return;
        setDetail(data);
        setError(null);
      })
      .catch((e: unknown) => {
        if (!cancelled)
          setError(e instanceof Error ? e.message : 'Error cargando el pedido');
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [id]);

  // Realtime GPS: suscribe al repartidor mientras lleva el pedido en camino ('picked_up').
  useEffect(() => {
    const order = detail?.order;
    const driverId = order?.driver_id;
    const isTracking = order?.status === 'picked_up';
    if (!driverId || !isTracking) return;

    let active = true;
    const applyLocation = (row: {
      driver_id?: unknown;
      latitude?: unknown;
      longitude?: unknown;
    }) => {
      if (
        !active ||
        row.driver_id !== driverId ||
        typeof row.latitude !== 'number' ||
        typeof row.longitude !== 'number'
      ) {
        return;
      }
      setDriverCoords({ driverId, latitude: row.latitude, longitude: row.longitude });
    };

    const channel = supabase
      .channel(`driver_tracking_${driverId}_${Date.now()}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'driver_locations',
          filter: `driver_id=eq.${driverId}`,
        },
        (payload) => applyLocation(payload.new),
      )
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'driver_locations',
          filter: `driver_id=eq.${driverId}`,
        },
        (payload) => applyLocation(payload.new),
      )
      .subscribe();

    // Ubicación inicial antes del siguiente evento Realtime.
    supabase
      .from('driver_locations')
      .select('driver_id, latitude, longitude')
      .eq('driver_id', driverId)
      .eq('isActive', true)
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle()
      .then(({ data, error }) => {
        if (error) {
          console.warn('[order-tracking] No se pudo cargar GPS:', error.message);
          return;
        }
        if (data) applyLocation(data);
      });

    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, [detail?.order]);

  // Carga nombre y teléfono del repartidor asignado mientras el pedido sigue activo.
  const orderIdForDriver = detail?.order.id ?? null;
  const orderDriverId = detail?.order.driver_id ?? null;
  const orderStatusForDriver = detail?.order.status ?? null;

  useEffect(() => {
    const isActiveWithDriver =
      Boolean(orderDriverId) &&
      (orderStatusForDriver === 'accepted' ||
        orderStatusForDriver === 'preparing' ||
        orderStatusForDriver === 'ready' ||
        orderStatusForDriver === 'picked_up');

    if (!orderIdForDriver || !isActiveWithDriver) {
      return;
    }

    let cancelled = false;
    fetchOrderDriverContact(orderIdForDriver)
      .then((contact) => {
        if (!cancelled) setDriverContact(contact);
      })
      .catch(() => {
        if (!cancelled) setDriverContact(null);
      });

    return () => {
      cancelled = true;
    };
  }, [orderIdForDriver, orderDriverId, orderStatusForDriver]);

  // Realtime: UPDATE de este pedido y de su pago -> el timeline, driver_id y tiempos avanzan solos.
  useEffect(() => {
    if (!id) return;

    const channel = supabase
      .channel(`order_detail_${id}_${Date.now()}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'orders', filter: `id=eq.${id}` },
        (payload) => {
          const updated = payload.new as Order;
          setDetail((prev) =>
            prev && prev.order.id === updated.id
              ? {
                  ...prev,
                  order: {
                    ...prev.order,
                    ...updated,
                    restaurants: prev.order.restaurants,
                  },
                }
              : prev,
          );
        },
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'order_payments',
          filter: `order_id=eq.${id}`,
        },
        (payload) => {
          const updatedPayment = payload.new as OrderPayment;
          setDetail((prev) =>
            prev ? { ...prev, payment: updatedPayment } : prev,
          );
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [id]);

  if (!id) {
    return <Redirect href="/(client)/(tabs)/orders" />;
  }

  if (isLoading) {
    return (
      <SafeAreaView className="flex-1 items-center justify-center bg-white">
        <ActivityIndicator size="large" color="#208AEF" />
      </SafeAreaView>
    );
  }

  if (error || !detail) {
    return (
      <SafeAreaView className="flex-1 items-center justify-center gap-3 bg-white px-8">
        <Ionicons name="alert-circle-outline" size={40} color="#94A3B8" />
        <Text className="text-center text-sm text-slate-500">
          {error ?? 'No se encontró el pedido.'}
        </Text>
        <Pressable
          onPress={() => router.back()}
          className="rounded-xl bg-primary px-6 py-3 active:opacity-80"
        >
          <Text className="font-semibold text-white">Volver</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  const { order, items, payment, deliveryPin } = detail;
  const currentIndex = STEP_INDEX[order.status];
  const isCancelled = order.status === 'cancelled';

  // Fallback si no hay fila de pago: derivar del pedido.
  const subtotal =
    payment?.subtotal ??
    items.reduce((acc, item) => acc + item.unit_price * item.quantity, 0);
  const deliveryFee = payment?.delivery_fee ?? 0;
  const total = payment?.amount ?? order.total;

  return (
    <SafeAreaView edges={['top']} className="flex-1 bg-slate-50">
      {/* Cabecera */}
      <View className="flex-row items-center gap-3 bg-white px-4 py-3">
        <Pressable
          onPress={() => router.back()}
          className="h-10 w-10 items-center justify-center rounded-full bg-slate-100 active:opacity-70"
        >
          <Ionicons name="chevron-back" size={22} color="#334155" />
        </Pressable>
        <View className="flex-1">
          <Text className="text-lg font-bold text-slate-900">
            Pedido #{id.slice(0, 8).toUpperCase()}
          </Text>
          <Text className="text-xs text-slate-500">
            {formatDateTime(order.created_at)}
          </Text>
        </View>
        <OrderStatusBadge status={order.status} />
      </View>

      <ScrollView contentContainerStyle={{ padding: 16, gap: 16 }}>
        {/* Mapa en vivo mientras el pedido está en camino (picked_up). */}
        {order.status === 'picked_up' &&
          order.driver_id && (
            <View className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
              {driverCoords?.driverId === order.driver_id ? (
                <DriverTrackingMap
                  latitude={driverCoords.latitude}
                  longitude={driverCoords.longitude}
                  destinationLatitude={order.delivery_latitude}
                  destinationLongitude={order.delivery_longitude}
                  destinationLabel={order.deliveryAddress}
                />
              ) : (
                <View className="h-[260px] items-center justify-center gap-2 bg-slate-100">
                  <ActivityIndicator size="large" color="#208AEF" />
                  <Text className="text-sm text-slate-500">
                    Buscando al repartidor…
                  </Text>
                </View>
              )}
            </View>
          )}

        {/* Tarjeta del repartidor asignado con botón de llamada directa */}
        {driverContact &&
          driverContact.driver_id === order.driver_id &&
          (order.status === 'accepted' ||
            order.status === 'preparing' ||
            order.status === 'ready' ||
            order.status === 'picked_up') && (
            <View className="flex-row items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4">
              <View className="h-11 w-11 items-center justify-center rounded-full bg-blue-50">
                <Ionicons name="bicycle" size={22} color="#208AEF" />
              </View>
              <View className="flex-1">
                <Text className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  {order.status === 'picked_up'
                    ? 'Repartidor en camino'
                    : 'Repartidor asignado'}
                </Text>
                <Text
                  className="mt-0.5 text-sm font-extrabold text-slate-900"
                  numberOfLines={1}
                >
                  {driverContact.driver_name ?? 'Repartidor Al Toque'}
                </Text>
                {driverContact.driver_phone && (
                  <Text className="text-xs text-slate-500">
                    {driverContact.driver_phone}
                  </Text>
                )}
              </View>
              {driverContact.driver_phone && (
                <Pressable
                  onPress={() => void callPhoneNumber(driverContact.driver_phone)}
                  accessibilityLabel="Llamar al repartidor"
                  className="min-h-[44px] flex-row items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2.5 active:opacity-85"
                >
                  <Ionicons name="call" size={16} color="#FFFFFF" />
                  <Text className="text-xs font-bold text-white">Llamar</Text>
                </Pressable>
              )}
            </View>
          )}

        {/* Parte 1: Timeline (o banner de cancelado) */}
        {isCancelled ? (
          <View className="flex-row items-center gap-3 rounded-2xl border border-red-200 bg-red-50 p-4">
            <Ionicons name="close-circle" size={28} color="#DC2626" />
            <View className="flex-1">
              <Text className="font-bold text-red-700">Pedido cancelado</Text>
              <Text className="text-sm text-red-500">
                Este pedido fue cancelado y no seguirá avanzando.
              </Text>
            </View>
          </View>
        ) : (
          <View className="rounded-2xl border border-slate-200 bg-white p-4">
            {order.estimated_prep_time != null &&
              order.estimated_prep_time > 0 &&
              (order.status === 'accepted' ||
                order.status === 'preparing' ||
                order.status === 'ready') && (
                <View className="mb-4 flex-row items-center gap-2 rounded-xl bg-amber-50 px-3 py-2.5">
                  <Ionicons name="time-outline" size={18} color="#D97706" />
                  <Text className="text-xs font-semibold text-amber-800">
                    Tiempo estimado de preparación: ~{order.estimated_prep_time} min
                  </Text>
                </View>
              )}
            {STEPS.map((step, index) => {
              const isDone = currentIndex >= index;
              const isLast = index === STEPS.length - 1;
              return (
                <View key={step.key} className="flex-row">
                  {/* Riel: círculo + conector */}
                  <View className="items-center">
                    <View
                      className={`h-9 w-9 items-center justify-center rounded-full ${
                        isDone ? 'bg-primary' : 'bg-slate-200'
                      }`}
                    >
                      <Ionicons
                        name={step.icon}
                        size={18}
                        color={isDone ? '#fff' : '#94A3B8'}
                      />
                    </View>
                    {!isLast && (
                      <View
                        className={`w-0.5 flex-1 ${
                          currentIndex > index ? 'bg-primary' : 'bg-slate-200'
                        }`}
                      />
                    )}
                  </View>
                  <View className={`ml-3 flex-1 pt-2 ${isLast ? '' : 'pb-6'}`}>
                    <Text
                      className={`text-sm font-semibold ${
                        isDone ? 'text-slate-900' : 'text-slate-400'
                      }`}
                    >
                      {step.label}
                    </Text>
                  </View>
                </View>
              );
            })}
          </View>
        )}

        {/* Código PIN de entrega segura (4 dígitos) */}
        {!isCancelled &&
          order.status !== 'delivered' &&
          order.fulfillment_type !== 'pickup' &&
          deliveryPin != null &&
          deliveryPin.length > 0 && (
            <View className="gap-3 rounded-2xl border border-blue-200 bg-blue-50/70 p-4">
              <View className="flex-row items-center gap-2.5">
                <View className="h-9 w-9 items-center justify-center rounded-full bg-primary/15">
                  <Ionicons
                    name="shield-checkmark-outline"
                    size={20}
                    color="#208AEF"
                  />
                </View>
                <View className="flex-1">
                  <Text className="text-sm font-extrabold text-slate-900">
                    Código PIN de Entrega Segura
                  </Text>
                  <Text className="text-xs text-slate-600">
                    Díctaselo al repartidor únicamente al recibir tu pedido
                  </Text>
                </View>
              </View>

              <View className="flex-row items-center justify-center gap-2.5 py-1">
                {deliveryPin.split('').map((digit, idx) => (
                  <View
                    key={`${idx}-${digit}`}
                    className="h-12 w-12 items-center justify-center rounded-xl border border-blue-200 bg-white shadow-sm"
                  >
                    <Text className="text-xl font-black text-primary">
                      {digit}
                    </Text>
                  </View>
                ))}
              </View>
            </View>
          )}

        {order.status === 'delivered' && !isCheckingReview && (
          orderReview ? (
            <Pressable
              onPress={() =>
                router.push({
                  pathname: '/(client)/order/review/[order_id]',
                  params: { order_id: order.id },
                })
              }
              className="flex-row items-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 active:opacity-80"
            >
              <View className="h-11 w-11 items-center justify-center rounded-full bg-emerald-100">
                <Ionicons name="checkmark-circle" size={23} color="#059669" />
              </View>
              <View className="flex-1">
                <Text className="font-bold text-emerald-900">
                  ¡Encuesta completada! ({computeDimensionAverages(orderReview).overall.toFixed(1)} / 5.0)
                </Text>
                <Text className="mt-0.5 text-sm text-emerald-700">
                  Gracias por evaluarnos · Toca para ver tu resumen.
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color="#047857" />
            </Pressable>
          ) : (
            <Pressable
              onPress={() =>
                router.push({
                  pathname: '/(client)/order/review/[order_id]',
                  params: { order_id: order.id },
                })
              }
              className="flex-row items-center gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 active:opacity-80"
            >
              <View className="h-11 w-11 items-center justify-center rounded-full bg-amber-100">
                <Ionicons name="star" size={21} color="#D97706" />
              </View>
              <View className="flex-1">
                <Text className="font-bold text-amber-950">
                  ¿Cómo fue tu experiencia?
                </Text>
                <Text className="mt-0.5 text-sm text-amber-800">
                  Responde la encuesta de satisfacción (11 preguntas · ~1 min).
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color="#B45309" />
            </Pressable>
          )
        )}

        {/* Restaurante */}
        <View className="gap-1.5 rounded-2xl border border-slate-200 bg-white p-4">
          <Text className="text-base font-bold text-slate-900">
            {order.restaurants?.name ?? 'Restaurante'}
          </Text>
          {order.restaurants?.address && (
            <View className="flex-row items-center gap-1.5">
              <Ionicons name="location-outline" size={14} color="#64748B" />
              <Text className="flex-1 text-sm text-slate-500" numberOfLines={1}>
                {order.restaurants.address}
              </Text>
            </View>
          )}
          {order.restaurants?.phone && (
            <View className="mt-1 flex-row items-center justify-between gap-2">
              <View className="flex-row items-center gap-1.5">
                <Ionicons name="call-outline" size={14} color="#64748B" />
                <Text className="text-sm text-slate-600">
                  {order.restaurants.phone}
                </Text>
              </View>
              <Pressable
                onPress={() =>
                  void callPhoneNumber(
                    order.restaurants?.phone,
                    'Este restaurante no tiene teléfono registrado.',
                  )
                }
                accessibilityRole="button"
                accessibilityLabel="Llamar al restaurante"
                className="flex-row items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1.5 active:opacity-70"
              >
                <Ionicons name="call" size={14} color="#208AEF" />
                <Text className="text-xs font-bold text-primary">Llamar</Text>
              </Pressable>
            </View>
          )}
        </View>

        {/* Parte 2: Items */}
        <View className="gap-2">
          <Text className="text-sm font-semibold text-slate-700">
            Tu pedido ({items.length} {items.length === 1 ? 'plato' : 'platos'})
          </Text>
          <View className="gap-3 rounded-2xl border border-slate-200 bg-white p-4">
            {items.map((item) => (
              <View key={item.id} className="flex-row items-center gap-3">
                {item.menu_items?.image_url ? (
                  <Image
                    source={{ uri: item.menu_items.image_url }}
                    style={{ width: 44, height: 44, borderRadius: 10 }}
                    contentFit="cover"
                    transition={150}
                  />
                ) : (
                  <View className="h-11 w-11 items-center justify-center rounded-xl bg-slate-100">
                    <Ionicons name="fast-food-outline" size={20} color="#94A3B8" />
                  </View>
                )}
                <Text className="w-8 text-sm font-bold text-primary">
                  {item.quantity}x
                </Text>
                <View className="flex-1">
                  <Text
                    className="text-sm text-slate-700"
                    numberOfLines={2}
                  >
                    {item.menu_items?.name ?? 'Plato'}
                  </Text>
                  {Array.isArray(item.options) && item.options.length > 0 && (
                    <Text className="text-xs text-slate-400 mt-0.5">
                      {(item.options as { optionName: string }[]).map((o) => o.optionName).join(', ')}
                    </Text>
                  )}
                </View>
                <Text className="text-sm font-medium text-slate-900">
                  {formatPrice(item.unit_price * item.quantity)}
                </Text>
              </View>
            ))}
          </View>
        </View>

        {/* Desglose de pago */}
        <View className="gap-3 rounded-2xl border border-slate-200 bg-white p-4">
          {payment && (
            <View className="flex-row justify-between">
              <Text className="text-sm text-slate-500">Método de pago</Text>
              <Text className="text-sm font-medium uppercase text-slate-900">
                {payment.payment_method_code}
              </Text>
            </View>
          )}
          <View className="flex-row justify-between">
            <Text className="text-sm text-slate-500">Subtotal</Text>
            <Text className="text-sm font-medium text-slate-900">
              {formatPrice(subtotal)}
            </Text>
          </View>
          <View className="flex-row justify-between">
            <Text className="text-sm text-slate-500">Delivery</Text>
            <Text className="text-sm font-medium text-slate-900">
              {deliveryFee === 0 ? 'Gratis' : formatPrice(deliveryFee)}
            </Text>
          </View>
          <View className="h-px bg-slate-100" />
          <View className="flex-row justify-between">
            <Text className="text-base font-bold text-slate-900">Total</Text>
            <Text className="text-base font-bold text-primary">
              {formatPrice(total)}
            </Text>
          </View>
        </View>
      </ScrollView>

      {/* Invitación automática al completarse la entrega en tiempo real */}
      <Modal
        visible={showSurveyModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowSurveyModal(false)}
      >
        <View className="flex-1 items-center justify-center bg-black/50 px-6">
          <View className="w-full max-w-sm items-center rounded-3xl bg-white p-6 shadow-xl">
            <View className="h-16 w-16 items-center justify-center rounded-full bg-emerald-100">
              <Ionicons name="checkmark-circle" size={38} color="#059669" />
            </View>
            <Text className="mt-4 text-center text-xl font-extrabold text-slate-900">
              ¡Tu pedido fue entregado!
            </Text>
            <Text className="mt-2 text-center text-sm leading-5 text-slate-500">
              ¿Nos regalas 1 minuto? Responde esta breve encuesta de 11 preguntas
              para evaluar tu experiencia con Al Toque.
            </Text>

            <Pressable
              onPress={() => {
                setShowSurveyModal(false);
                router.push({
                  pathname: '/(client)/order/review/[order_id]',
                  params: { order_id: order.id },
                });
              }}
              className="mt-6 w-full flex-row items-center justify-center gap-2 rounded-2xl bg-primary py-4 active:opacity-85"
            >
              <Ionicons name="star" size={18} color="#FFFFFF" />
              <Text className="text-base font-bold text-white">
                Responder encuesta
              </Text>
            </Pressable>

            <Pressable
              onPress={() => setShowSurveyModal(false)}
              className="mt-2.5 w-full items-center justify-center rounded-2xl py-3 active:bg-slate-100"
            >
              <Text className="text-sm font-semibold text-slate-500">
                Más tarde
              </Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}
