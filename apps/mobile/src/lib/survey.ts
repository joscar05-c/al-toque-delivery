import { Ionicons } from '@expo/vector-icons';

import { supabase } from '@/lib/supabase';

export type SurveyRatingKey =
  | 'q1_app_loading_speed'
  | 'q2_product_selection_ease'
  | 'q3_menu_navigation_ease'
  | 'q4_order_accuracy'
  | 'q5_payment_address_accuracy'
  | 'q6_order_tracking_visibility'
  | 'q7_communication_need'
  | 'q8_delivery_timeliness'
  | 'q9_app_vs_phone_speed'
  | 'q10_overall_satisfaction'
  | 'q11_recommendation_likelihood';

export type SurveyRatings = Record<SurveyRatingKey, number>;

export interface SurveyOption {
  value: 1 | 2 | 3 | 4 | 5;
  label: string;
}

export interface SurveyQuestion {
  number: number;
  key: SurveyRatingKey;
  prompt: string;
  options: readonly [
    SurveyOption,
    SurveyOption,
    SurveyOption,
    SurveyOption,
    SurveyOption,
  ];
}

export interface SurveyDimension {
  id: 'usability' | 'accuracy' | 'monitoring' | 'efficiency' | 'satisfaction';
  title: string;
  shortTitle: string;
  subtitle: string;
  icon: React.ComponentProps<typeof Ionicons>['name'];
  accentColor: string;
  badgeBgClass: string;
  questions: readonly SurveyQuestion[];
}

/**
 * Encuesta Post-Test oficial (Anexo 3 de la tesis, págs. 172-174).
 * 11 preguntas en escala Likert (1 a 5) agrupadas en 5 dimensiones.
 */
export const SURVEY_DIMENSIONS: readonly SurveyDimension[] = [
  {
    id: 'usability',
    title: 'Interfaz / Usabilidad',
    shortTitle: 'Usabilidad',
    subtitle: 'Rapidez de carga y facilidad para pedir en la aplicación',
    icon: 'phone-portrait-outline',
    accentColor: '#208AEF',
    badgeBgClass: 'bg-blue-50',
    questions: [
      {
        number: 1,
        key: 'q1_app_loading_speed',
        prompt:
          '¿Qué tan rápido fue abrir la app y empezar tu pedido (carga de la aplicación)?',
        options: [
          { value: 1, label: 'Muy lento' },
          { value: 2, label: 'Lento' },
          { value: 3, label: 'Aceptable' },
          { value: 4, label: 'Rápido' },
          { value: 5, label: 'Muy rápido' },
        ],
      },
      {
        number: 2,
        key: 'q2_product_selection_ease',
        prompt:
          '¿Qué tan fácil fue seleccionar sus productos e ingresar sus datos en la app?',
        options: [
          { value: 1, label: 'Muy difícil' },
          { value: 2, label: 'Difícil' },
          { value: 3, label: 'Regular' },
          { value: 4, label: 'Fácil' },
          { value: 5, label: 'Muy fácil' },
        ],
      },
      {
        number: 3,
        key: 'q3_menu_navigation_ease',
        prompt:
          '¿Qué tan fácil fue encontrar el menú y ver los precios actualizados en la app?',
        options: [
          { value: 1, label: 'Muy difícil' },
          { value: 2, label: 'Difícil' },
          { value: 3, label: 'Regular' },
          { value: 4, label: 'Fácil' },
          { value: 5, label: 'Muy fácil' },
        ],
      },
    ],
  },
  {
    id: 'accuracy',
    title: 'Precisión',
    shortTitle: 'Precisión',
    subtitle: 'Exactitud de los productos, monto cobrado y dirección',
    icon: 'checkmark-done-circle-outline',
    accentColor: '#059669',
    badgeBgClass: 'bg-emerald-50',
    questions: [
      {
        number: 4,
        key: 'q4_order_accuracy',
        prompt:
          '¿El pedido que recibió coincide exactamente con lo que seleccionó en la pantalla?',
        options: [
          { value: 1, label: 'No, hubo muchos errores' },
          { value: 2, label: 'Hubo varios errores' },
          { value: 3, label: 'Hubo pocos errores' },
          { value: 4, label: 'Casi idéntico, con mínimos detalles' },
          { value: 5, label: 'Sí, es idéntico' },
        ],
      },
      {
        number: 5,
        key: 'q5_payment_address_accuracy',
        prompt:
          '¿El monto cobrado y la dirección de entrega fueron los correctos según lo que indicaba la app?',
        options: [
          { value: 1, label: 'No, fueron incorrectos' },
          { value: 2, label: 'Mayormente incorrectos' },
          { value: 3, label: 'Parcialmente correctos' },
          { value: 4, label: 'Casi siempre correctos' },
          { value: 5, label: 'Sí, totalmente correctos' },
        ],
      },
    ],
  },
  {
    id: 'monitoring',
    title: 'Monitoreo',
    shortTitle: 'Monitoreo',
    subtitle: 'Visibilidad del estado y seguimiento del pedido en tiempo real',
    icon: 'locate-outline',
    accentColor: '#7C3AED',
    badgeBgClass: 'bg-violet-50',
    questions: [
      {
        number: 6,
        key: 'q6_order_tracking_visibility',
        prompt:
          '¿La app le permitió ver visualmente en qué etapa estaba tu pedido (preparación, en camino)?',
        options: [
          { value: 1, label: 'No me mostró nada' },
          { value: 2, label: 'Me mostró muy poco' },
          { value: 3, label: 'Me mostró algunas etapas' },
          { value: 4, label: 'Me mostró casi todo el proceso' },
          { value: 5, label: 'Me mostró todo el proceso' },
        ],
      },
      {
        number: 7,
        key: 'q7_communication_need',
        prompt:
          '¿Sintió usted la necesidad de llamar al restaurante o al repartidor para preguntar por tu pedido?',
        options: [
          { value: 1, label: 'Sí, tuve que llamar varias veces' },
          { value: 2, label: 'Sí, tuve que llamar al menos una vez' },
          { value: 3, label: 'Dudé en llamar, pero al final no lo hice' },
          { value: 4, label: 'No, la información casi siempre fue suficiente' },
          {
            value: 5,
            label: 'No, la app me mantuvo informado en todo momento',
          },
        ],
      },
    ],
  },
  {
    id: 'efficiency',
    title: 'Puntualidad / Eficiencia',
    shortTitle: 'Eficiencia',
    subtitle: 'Cumplimiento del tiempo estimado y rapidez frente a llamadas',
    icon: 'time-outline',
    accentColor: '#D97706',
    badgeBgClass: 'bg-amber-50',
    questions: [
      {
        number: 8,
        key: 'q8_delivery_timeliness',
        prompt:
          '¿Su pedido llegó dentro del rango de minutos que la app estimó?',
        options: [
          { value: 1, label: 'Llegó mucho después' },
          { value: 2, label: 'Llegó después' },
          { value: 3, label: 'Llegó casi en el rango estimado' },
          { value: 4, label: 'Llegó dentro del rango estimado' },
          { value: 5, label: 'Llegó a tiempo o antes' },
        ],
      },
      {
        number: 9,
        key: 'q9_app_vs_phone_speed',
        prompt:
          '¿Considera usted que pedir por la app hizo que el proceso fuera más rápido que pedir por teléfono?',
        options: [
          { value: 1, label: 'Mucho más lento con la app' },
          { value: 2, label: 'Más lento con la app' },
          { value: 3, label: 'Igual de rápido / No hay diferencia' },
          { value: 4, label: 'Más rápido con la app' },
          { value: 5, label: 'Mucho más rápido con la app' },
        ],
      },
    ],
  },
  {
    id: 'satisfaction',
    title: 'Satisfacción General',
    shortTitle: 'Satisfacción',
    subtitle: 'Valoración global y recomendación del servicio en Bagua',
    icon: 'star-outline',
    accentColor: '#F29F30',
    badgeBgClass: 'bg-orange-50',
    questions: [
      {
        number: 10,
        key: 'q10_overall_satisfaction',
        prompt:
          'En una escala de 1 a 5 (siendo 1=Muy Insatisfecho y 5=Muy Satisfecho), ¿cuál es su satisfacción general con esta nueva experiencia de usar la app?',
        options: [
          { value: 1, label: 'Muy insatisfecho' },
          { value: 2, label: 'Insatisfecho' },
          { value: 3, label: 'Neutral' },
          { value: 4, label: 'Satisfecho' },
          { value: 5, label: 'Muy satisfecho' },
        ],
      },
      {
        number: 11,
        key: 'q11_recommendation_likelihood',
        prompt:
          '¿Recomendarías a tus amigos usar esta aplicación para pedir delivery en Bagua?',
        options: [
          { value: 1, label: 'No la recomendaría' },
          { value: 2, label: 'La recomendaría muy poco' },
          { value: 3, label: 'La recomendaría moderadamente' },
          { value: 4, label: 'La recomendaría bastante' },
          { value: 5, label: 'La recomendaría totalmente' },
        ],
      },
    ],
  },
] as const;

export const ALL_SURVEY_QUESTIONS: readonly SurveyQuestion[] =
  SURVEY_DIMENSIONS.flatMap((dim) => dim.questions);

export const INITIAL_SURVEY_RATINGS: SurveyRatings = {
  q1_app_loading_speed: 0,
  q2_product_selection_ease: 0,
  q3_menu_navigation_ease: 0,
  q4_order_accuracy: 0,
  q5_payment_address_accuracy: 0,
  q6_order_tracking_visibility: 0,
  q7_communication_need: 0,
  q8_delivery_timeliness: 0,
  q9_app_vs_phone_speed: 0,
  q10_overall_satisfaction: 0,
  q11_recommendation_likelihood: 0,
};

export interface OrderReviewRecord extends SurveyRatings {
  id: string;
  order_id: string | null;
  comment: string | null;
  created_at: string;
}

export interface PendingReviewOrder {
  id: string;
  restaurantName: string;
  total: number;
  updatedAt: string;
}

export function computeDimensionAverages(ratings: SurveyRatings) {
  const perDimension = SURVEY_DIMENSIONS.map((dim) => {
    const sum = dim.questions.reduce((acc, q) => acc + ratings[q.key], 0);
    return {
      id: dim.id,
      title: dim.title,
      shortTitle: dim.shortTitle,
      icon: dim.icon,
      accentColor: dim.accentColor,
      badgeBgClass: dim.badgeBgClass,
      average: sum / dim.questions.length,
    };
  });

  const totalSum = ALL_SURVEY_QUESTIONS.reduce(
    (acc, q) => acc + ratings[q.key],
    0,
  );
  const overall = totalSum / ALL_SURVEY_QUESTIONS.length;

  return { perDimension, overall };
}

/** Busca si un pedido ya tiene una encuesta registrada en public.reviews. */
export async function fetchOrderReview(
  orderId: string,
): Promise<OrderReviewRecord | null> {
  const { data, error } = await supabase
    .from('reviews')
    .select(
      'id, order_id, q1_app_loading_speed, q2_product_selection_ease, q3_menu_navigation_ease, q4_order_accuracy, q5_payment_address_accuracy, q6_order_tracking_visibility, q7_communication_need, q8_delivery_timeliness, q9_app_vs_phone_speed, q10_overall_satisfaction, q11_recommendation_likelihood, comment, created_at',
    )
    .eq('order_id', orderId)
    .maybeSingle();

  if (error) throw error;
  return (data as OrderReviewRecord | null) ?? null;
}

/**
 * Busca el pedido entregado más reciente (últimos 14 días) del cliente
 * que aún no tiene encuesta respondida.
 */
export async function fetchPendingReviewOrder(
  userId: string,
): Promise<PendingReviewOrder | null> {
  const cutoffIso = new Date(
    Date.now() - 14 * 24 * 60 * 60 * 1000,
  ).toISOString();

  const { data: deliveredOrders, error: ordersError } = await supabase
    .from('orders')
    .select('id, total, updated_at, restaurants(name)')
    .eq('client_id', userId)
    .eq('status', 'delivered')
    .gte('updated_at', cutoffIso)
    .order('updated_at', { ascending: false })
    .limit(5);

  if (ordersError || !deliveredOrders || deliveredOrders.length === 0) {
    return null;
  }

  const orderIds = deliveredOrders.map((o) => o.id);
  const { data: existingReviews, error: reviewsError } = await supabase
    .from('reviews')
    .select('order_id')
    .in('order_id', orderIds);

  if (reviewsError) return null;

  const reviewedIds = new Set(
    (existingReviews ?? [])
      .map((r) => r.order_id)
      .filter((id): id is string => Boolean(id)),
  );

  const pending = deliveredOrders.find((o) => !reviewedIds.has(o.id));
  if (!pending) return null;

  const rest = pending.restaurants as { name?: string | null } | null;
  return {
    id: pending.id,
    restaurantName: rest?.name?.trim() || 'Tu restaurante',
    total: Number(pending.total ?? 0),
    updatedAt: pending.updated_at,
  };
}
