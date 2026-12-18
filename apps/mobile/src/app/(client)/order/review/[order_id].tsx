import { Ionicons } from '@expo/vector-icons';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  ALL_SURVEY_QUESTIONS,
  INITIAL_SURVEY_RATINGS,
  SURVEY_DIMENSIONS,
  computeDimensionAverages,
  fetchOrderReview,
  type OrderReviewRecord,
  type SurveyRatings,
} from '@/lib/survey';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/store/authStore';

/**
 * Cuestionario Post-Entrega (Anexo 3 — Encuesta Post-Test).
 * Guiado en 5 dimensiones (11 preguntas Likert 1–5 + comentario opcional)
 * con detección de encuesta ya completada para evitar duplicados.
 */
export default function OrderReviewScreen() {
  const { order_id: orderId } = useLocalSearchParams<{ order_id: string }>();
  const userId = useAuthStore((state) => state.session?.user.id);
  const scrollRef = useRef<ScrollView>(null);

  const [ratings, setRatings] = useState<SurveyRatings>(INITIAL_SURVEY_RATINGS);
  const [comment, setComment] = useState('');
  const [stepIndex, setStepIndex] = useState(0);
  const [restaurantName, setRestaurantName] = useState<string | null>(null);
  const [existingReview, setExistingReview] =
    useState<OrderReviewRecord | null>(null);
  const [justSubmitted, setJustSubmitted] = useState(false);

  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Valida que el pedido pertenezca al usuario, esté entregado y verifica si ya existe encuesta.
  useEffect(() => {
    let cancelled = false;
    if (!orderId || !userId) return;

    Promise.all([
      supabase
        .from('orders')
        .select('id, status, restaurants(name)')
        .eq('id', orderId)
        .eq('client_id', userId)
        .single(),
      fetchOrderReview(orderId),
    ])
      .then(([orderResult, review]) => {
        if (cancelled) return;
        if (orderResult.error) {
          setError(orderResult.error.message);
          return;
        }
        if (orderResult.data.status !== 'delivered') {
          setError('El pedido aún no fue entregado.');
          return;
        }
        const rest = orderResult.data.restaurants as {
          name?: string | null;
        } | null;
        setRestaurantName(rest?.name?.trim() || null);
        setExistingReview(review);
        setError(null);
      })
      .catch((requestError: unknown) => {
        if (cancelled) return;
        setError(
          requestError instanceof Error
            ? requestError.message
            : 'No se pudo validar el pedido.',
        );
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [orderId, userId]);

  const totalQuestions = ALL_SURVEY_QUESTIONS.length;
  const answeredCount = useMemo(
    () => ALL_SURVEY_QUESTIONS.filter(({ key }) => ratings[key] >= 1).length,
    [ratings],
  );

  const currentDimension = SURVEY_DIMENSIONS[stepIndex];
  const isLastStep = stepIndex === SURVEY_DIMENSIONS.length - 1;

  const isCurrentStepComplete = currentDimension.questions.every(
    ({ key }) => ratings[key] >= 1 && ratings[key] <= 5,
  );

  const goToStep = (next: number) => {
    setStepIndex(next);
    scrollRef.current?.scrollTo({ y: 0, animated: true });
  };

  const handleNextStep = () => {
    if (!isCurrentStepComplete) {
      Alert.alert(
        'Respuestas pendientes',
        `Responde todas las preguntas de "${currentDimension.title}" para continuar.`,
      );
      return;
    }
    if (!isLastStep) {
      goToStep(stepIndex + 1);
    }
  };

  const submitReview = async () => {
    if (!orderId || isSubmitting) return;

    const firstMissingDimIndex = SURVEY_DIMENSIONS.findIndex((dim) =>
      dim.questions.some(({ key }) => ratings[key] < 1 || ratings[key] > 5),
    );
    if (firstMissingDimIndex !== -1) {
      goToStep(firstMissingDimIndex);
      Alert.alert(
        'Encuesta incompleta',
        'Por favor responde las 11 preguntas antes de enviar.',
      );
      return;
    }

    setIsSubmitting(true);
    try {
      const { data, error: reviewError } = await supabase
        .from('reviews')
        .insert({
          order_id: orderId,
          ...ratings,
          comment: comment.trim() || null,
        })
        .select(
          'id, order_id, q1_app_loading_speed, q2_product_selection_ease, q3_menu_navigation_ease, q4_order_accuracy, q5_payment_address_accuracy, q6_order_tracking_visibility, q7_communication_need, q8_delivery_timeliness, q9_app_vs_phone_speed, q10_overall_satisfaction, q11_recommendation_likelihood, comment, created_at',
        )
        .single();

      if (reviewError) {
        // Maneja el caso de envío duplicado (UNIQUE order_id) cargando el registro existente
        if (reviewError.code === '23505') {
          const saved = await fetchOrderReview(orderId);
          if (saved) {
            setExistingReview(saved);
            return;
          }
        }
        throw reviewError;
      }

      setExistingReview(data as OrderReviewRecord);
      setJustSubmitted(true);
    } catch (e) {
      Alert.alert(
        'No se pudo enviar',
        e instanceof Error ? e.message : 'Inténtalo de nuevo.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!orderId) return <Redirect href="/(client)/(tabs)" />;

  if (isLoading || error) {
    return (
      <SafeAreaView className="flex-1 items-center justify-center gap-3 bg-slate-50 px-8">
        {isLoading ? (
          <ActivityIndicator size="large" color="#F29F30" />
        ) : (
          <>
            <Ionicons name="alert-circle-outline" size={42} color="#94A3B8" />
            <Text className="text-center text-sm text-slate-600">{error}</Text>
            <Pressable
              onPress={() => router.back()}
              className="rounded-xl bg-primary px-6 py-3 active:opacity-80"
            >
              <Text className="font-semibold text-white">Volver</Text>
            </Pressable>
          </>
        )}
      </SafeAreaView>
    );
  }

  // Pantalla de resumen cuando la encuesta ya fue enviada (o acaba de completarse).
  if (existingReview) {
    const summary = computeDimensionAverages(existingReview);
    return (
      <SafeAreaView edges={['top', 'bottom']} className="flex-1 bg-slate-50">
        <View className="flex-row items-center gap-3 border-b border-slate-100 bg-white px-4 py-3">
          <Pressable
            onPress={() => router.back()}
            className="h-11 w-11 items-center justify-center rounded-full bg-slate-100 active:opacity-70"
            accessibilityLabel="Volver"
          >
            <Ionicons name="chevron-back" size={22} color="#334155" />
          </Pressable>
          <View className="flex-1">
            <Text className="text-base font-bold text-slate-900">
              Encuesta Completada
            </Text>
            <Text className="text-xs text-slate-500">
              Pedido #{orderId.slice(0, 8).toUpperCase()}
              {restaurantName ? ` · ${restaurantName}` : ''}
            </Text>
          </View>
        </View>

        <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }}>
          <View className="items-center rounded-2xl border border-emerald-200 bg-white px-5 py-6">
            <View className="h-14 w-14 items-center justify-center rounded-full bg-emerald-100">
              <Ionicons name="checkmark-circle" size={34} color="#059669" />
            </View>
            <Text className="mt-3 text-center text-lg font-extrabold text-slate-900">
              {justSubmitted
                ? '¡Gracias por tu calificación!'
                : 'Ya calificaste este pedido'}
            </Text>
            <Text className="mt-1 text-center text-sm text-slate-500">
              Tu opinión nos ayuda a mejorar el servicio de delivery en Bagua.
            </Text>

            <View className="mt-4 flex-row items-baseline gap-1 rounded-2xl bg-amber-50 px-5 py-2.5">
              <Ionicons name="star" size={20} color="#D97706" />
              <Text className="text-2xl font-black text-amber-800">
                {summary.overall.toFixed(1)}
              </Text>
              <Text className="text-sm font-semibold text-amber-700">/ 5.0</Text>
            </View>
          </View>

          <View className="gap-3 rounded-2xl border border-slate-200 bg-white p-4">
            <Text className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Resumen por dimensión
            </Text>
            {summary.perDimension.map((dim) => (
              <View
                key={dim.id}
                className="flex-row items-center justify-between gap-3 border-t border-slate-100 pt-3 first:border-t-0 first:pt-0"
              >
                <View className="flex-row items-center gap-2.5 flex-1">
                  <View
                    className={`h-9 w-9 items-center justify-center rounded-xl ${dim.badgeBgClass}`}
                  >
                    <Ionicons
                      name={dim.icon}
                      size={18}
                      color={dim.accentColor}
                    />
                  </View>
                  <Text className="text-sm font-semibold text-slate-800">
                    {dim.title}
                  </Text>
                </View>
                <View className="flex-row items-center gap-1 rounded-full bg-slate-100 px-3 py-1">
                  <Ionicons name="star" size={13} color="#F59E0B" />
                  <Text className="text-xs font-extrabold text-slate-800">
                    {dim.average.toFixed(1)}
                  </Text>
                </View>
              </View>
            ))}
          </View>

          {existingReview.comment && (
            <View className="gap-1.5 rounded-2xl border border-slate-200 bg-white p-4">
              <Text className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Tu comentario
              </Text>
              <Text className="text-sm leading-5 text-slate-700">
                “{existingReview.comment}”
              </Text>
            </View>
          )}

          <Pressable
            onPress={() => router.replace('/(client)/(tabs)')}
            className="mt-1 flex-row items-center justify-center gap-2 rounded-xl bg-primary py-4 active:opacity-85"
          >
            <Text className="text-base font-bold text-white">
              Volver al inicio
            </Text>
          </Pressable>
        </ScrollView>
      </SafeAreaView>
    );
  }

  const progressPct = Math.round(
    ((stepIndex + 1) / SURVEY_DIMENSIONS.length) * 100,
  );

  return (
    <SafeAreaView edges={['top', 'bottom']} className="flex-1 bg-slate-50">
      {/* Cabecera + progreso */}
      <View className="border-b border-slate-100 bg-white px-4 pt-3 pb-3.5">
        <View className="flex-row items-center gap-3">
          <Pressable
            onPress={() => router.back()}
            className="h-11 w-11 items-center justify-center rounded-full bg-slate-100 active:opacity-70"
            accessibilityLabel="Volver"
          >
            <Ionicons name="chevron-back" size={22} color="#334155" />
          </Pressable>
          <View className="flex-1">
            <Text className="text-base font-extrabold text-slate-900">
              Encuesta de Satisfacción
            </Text>
            <Text className="text-xs text-slate-500">
              Pedido #{orderId.slice(0, 8).toUpperCase()}
              {restaurantName ? ` · ${restaurantName}` : ''}
            </Text>
          </View>
          <View className="rounded-full bg-amber-50 px-3 py-1">
            <Text className="text-xs font-extrabold text-amber-800">
              {answeredCount}/{totalQuestions}
            </Text>
          </View>
        </View>

        {/* Barra de progreso por dimensiones */}
        <View className="mt-3 gap-1.5">
          <View className="flex-row items-center justify-between">
            <Text className="text-xs font-bold text-slate-600">
              Dimensión {stepIndex + 1} de {SURVEY_DIMENSIONS.length}:{' '}
              {currentDimension.shortTitle}
            </Text>
            <Text className="text-xs font-semibold text-slate-400">
              {progressPct}%
            </Text>
          </View>
          <View className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
            <View
              className="h-full rounded-full bg-primary"
              style={{ width: `${progressPct}%` }}
            />
          </View>

          {/* Navegación rápida por pasos */}
          <View className="mt-1.5 flex-row gap-1.5">
            {SURVEY_DIMENSIONS.map((dim, idx) => {
              const dimDone = dim.questions.every(
                ({ key }) => ratings[key] >= 1,
              );
              const isCurrent = idx === stepIndex;
              return (
                <Pressable
                  key={dim.id}
                  onPress={() => {
                    if (idx <= stepIndex || dimDone) {
                      goToStep(idx);
                    }
                  }}
                  className={`flex-1 items-center rounded-lg py-1.5 ${
                    isCurrent
                      ? 'bg-slate-900'
                      : dimDone
                        ? 'bg-emerald-50 border border-emerald-200'
                        : 'bg-slate-100'
                  }`}
                >
                  <Text
                    numberOfLines={1}
                    className={`text-[10px] font-bold ${
                      isCurrent
                        ? 'text-white'
                        : dimDone
                          ? 'text-emerald-700'
                          : 'text-slate-400'
                    }`}
                  >
                    {idx + 1}. {dim.shortTitle.slice(0, 6)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>

      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 28 }}
          keyboardShouldPersistTaps="handled"
        >
          {/* Tarjeta de dimensión actual */}
          <View className="flex-row items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4">
            <View
              className={`h-12 w-12 items-center justify-center rounded-2xl ${currentDimension.badgeBgClass}`}
            >
              <Ionicons
                name={currentDimension.icon}
                size={24}
                color={currentDimension.accentColor}
              />
            </View>
            <View className="flex-1">
              <Text className="text-base font-extrabold text-slate-900">
                {currentDimension.title}
              </Text>
              <Text className="mt-0.5 text-xs leading-4 text-slate-500">
                {currentDimension.subtitle}
              </Text>
            </View>
          </View>

          {/* Preguntas Likert de la dimensión actual */}
          {currentDimension.questions.map((question) => {
            const selectedValue = ratings[question.key];
            return (
              <View
                key={question.key}
                className="gap-3 rounded-2xl border border-slate-200 bg-white p-4"
              >
                <View className="flex-row items-start gap-2.5">
                  <View className="mt-0.5 h-6 w-6 items-center justify-center rounded-full bg-slate-900">
                    <Text className="text-xs font-extrabold text-white">
                      {question.number}
                    </Text>
                  </View>
                  <Text className="flex-1 text-sm font-bold leading-5 text-slate-900">
                    {question.prompt}
                  </Text>
                </View>

                <View className="gap-2">
                  {question.options.map((option) => {
                    const isSelected = selectedValue === option.value;
                    return (
                      <Pressable
                        key={option.value}
                        onPress={() =>
                          setRatings((current) => ({
                            ...current,
                            [question.key]: option.value,
                          }))
                        }
                        accessibilityRole="radio"
                        accessibilityState={{ selected: isSelected }}
                        accessibilityLabel={`${option.value}: ${option.label}`}
                        className={`min-h-[48px] flex-row items-center gap-3 rounded-xl border px-3.5 py-2.5 active:opacity-80 ${
                          isSelected
                            ? 'border-primary bg-amber-50'
                            : 'border-slate-200 bg-slate-50/70'
                        }`}
                      >
                        <View
                          className={`h-7 w-7 items-center justify-center rounded-full ${
                            isSelected ? 'bg-primary' : 'bg-white border border-slate-300'
                          }`}
                        >
                          <Text
                            className={`text-xs font-extrabold ${
                              isSelected ? 'text-white' : 'text-slate-600'
                            }`}
                          >
                            {option.value}
                          </Text>
                        </View>
                        <Text
                          className={`flex-1 text-sm ${
                            isSelected
                              ? 'font-bold text-slate-900'
                              : 'font-medium text-slate-700'
                          }`}
                        >
                          {option.label}
                        </Text>
                        {isSelected && (
                          <Ionicons
                            name="checkmark-circle"
                            size={20}
                            color="#F29F30"
                          />
                        )}
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            );
          })}

          {/* Comentario opcional en el último paso */}
          {isLastStep && (
            <View className="gap-2 rounded-2xl border border-slate-200 bg-white p-4">
              <Text className="text-sm font-bold text-slate-900">
                Comentario adicional (opcional)
              </Text>
              <Text className="text-xs text-slate-500">
                Si deseas, cuéntanos qué te gustó o qué podemos mejorar.
              </Text>
              <TextInput
                value={comment}
                onChangeText={setComment}
                placeholder="Escribe tu comentario aquí..."
                placeholderTextColor="#94A3B8"
                multiline
                maxLength={1000}
                textAlignVertical="top"
                className="min-h-24 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-sm text-slate-800"
              />
            </View>
          )}
        </ScrollView>

        {/* Barra inferior de navegación */}
        <View className="flex-row items-center gap-3 border-t border-slate-200 bg-white px-4 py-3">
          {stepIndex > 0 && (
            <Pressable
              onPress={() => goToStep(stepIndex - 1)}
              disabled={isSubmitting}
              className="min-h-[48px] flex-row items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-3 active:bg-slate-50"
            >
              <Ionicons name="arrow-back" size={18} color="#334155" />
              <Text className="text-sm font-bold text-slate-700">Anterior</Text>
            </Pressable>
          )}

          {!isLastStep ? (
            <Pressable
              onPress={handleNextStep}
              className={`min-h-[48px] flex-1 flex-row items-center justify-center gap-2 rounded-xl py-3.5 ${
                isCurrentStepComplete
                  ? 'bg-primary active:opacity-85'
                  : 'bg-slate-200'
              }`}
            >
              <Text
                className={`text-base font-bold ${
                  isCurrentStepComplete ? 'text-white' : 'text-slate-500'
                }`}
              >
                Siguiente dimensión
              </Text>
              <Ionicons
                name="arrow-forward"
                size={18}
                color={isCurrentStepComplete ? '#FFFFFF' : '#64748B'}
              />
            </Pressable>
          ) : (
            <Pressable
              onPress={() => void submitReview()}
              disabled={isSubmitting}
              className={`min-h-[48px] flex-1 flex-row items-center justify-center gap-2 rounded-xl py-3.5 ${
                isSubmitting
                  ? 'bg-primary/60'
                  : isCurrentStepComplete
                    ? 'bg-emerald-600 active:opacity-85'
                    : 'bg-slate-200'
              }`}
            >
              {isSubmitting ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <>
                  <Ionicons
                    name="checkmark-done"
                    size={19}
                    color={isCurrentStepComplete ? '#FFFFFF' : '#64748B'}
                  />
                  <Text
                    className={`text-base font-bold ${
                      isCurrentStepComplete ? 'text-white' : 'text-slate-500'
                    }`}
                  >
                    Enviar Encuesta
                  </Text>
                </>
              )}
            </Pressable>
          )}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
