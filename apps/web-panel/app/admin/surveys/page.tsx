import { redirect } from 'next/navigation';
import { authorizePanelRole, PANEL_ROLE_IDS } from '@/utils/firebase/authorization';
import SurveysManager, { type SurveyRowItem } from './SurveysManager';

export const dynamic = 'force-dynamic';

interface RawReviewRow {
  id: string;
  order_id: string | null;
  q1_app_loading_speed: number;
  q2_product_selection_ease: number;
  q3_menu_navigation_ease: number;
  q4_order_accuracy: number;
  q5_payment_address_accuracy: number;
  q6_order_tracking_visibility: number;
  q7_communication_need: number;
  q8_delivery_timeliness: number;
  q9_app_vs_phone_speed: number;
  q10_overall_satisfaction: number;
  q11_recommendation_likelihood: number;
  comment: string | null;
  created_at: string;
  order: {
    id: string;
    total: number | null;
    fulfillment_type: string | null;
    created_at: string | null;
    confirmed_at: string | null;
    updated_at: string | null;
    restaurant_id: string | null;
    restaurant: { id: string; name: string | null } | { id: string; name: string | null }[] | null;
  } | {
    id: string;
    total: number | null;
    fulfillment_type: string | null;
    created_at: string | null;
    confirmed_at: string | null;
    updated_at: string | null;
    restaurant_id: string | null;
    restaurant: { id: string; name: string | null } | { id: string; name: string | null }[] | null;
  }[] | null;
}

function diffSeconds(startIso: string | null | undefined, endIso: string | null | undefined): number | null {
  if (!startIso || !endIso) return null;
  const start = new Date(startIso).getTime();
  const end = new Date(endIso).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return null;
  return Math.round((end - start) / 1000);
}

export default async function AdminSurveysPage() {
  const access = await authorizePanelRole(PANEL_ROLE_IDS.admin);
  if (!access) redirect('/dashboard-redirect');

  const [{ data: rawReviews, error: reviewsError }, { data: rawRestaurants }] = await Promise.all([
    access.supabase
      .from('reviews')
      .select(`
        id,
        order_id,
        q1_app_loading_speed,
        q2_product_selection_ease,
        q3_menu_navigation_ease,
        q4_order_accuracy,
        q5_payment_address_accuracy,
        q6_order_tracking_visibility,
        q7_communication_need,
        q8_delivery_timeliness,
        q9_app_vs_phone_speed,
        q10_overall_satisfaction,
        q11_recommendation_likelihood,
        comment,
        created_at,
        order:orders(
          id,
          total,
          fulfillment_type,
          created_at,
          confirmed_at,
          updated_at,
          restaurant_id,
          restaurant:restaurants(id, name)
        )
      `)
      .order('created_at', { ascending: false }),
    access.supabase
      .from('restaurants')
      .select('id, name')
      .order('name'),
  ]);

  if (reviewsError) {
    console.error('[AdminSurveysPage] Error cargando encuestas:', reviewsError);
    return (
      <div className="section-card p-5" style={{ color: 'var(--danger)' }}>
        <p className="font-semibold text-sm">Error al cargar encuestas de satisfacción</p>
        <p className="text-xs mt-1 opacity-80">{reviewsError.message}</p>
      </div>
    );
  }

  const rows: SurveyRowItem[] = ((rawReviews ?? []) as unknown as RawReviewRow[]).map((r) => {
    const orderObj = Array.isArray(r.order) ? r.order[0] ?? null : r.order;
    const restObj = orderObj?.restaurant
      ? Array.isArray(orderObj.restaurant)
        ? orderObj.restaurant[0] ?? null
        : orderObj.restaurant
      : null;

    return {
      id: r.id,
      orderId: r.order_id,
      createdAt: r.created_at,
      restaurantId: restObj?.id ?? orderObj?.restaurant_id ?? null,
      restaurantName: restObj?.name?.trim() || 'Sin restaurante',
      fulfillmentType: orderObj?.fulfillment_type === 'pickup' ? 'pickup' : 'delivery',
      orderTotal: orderObj?.total != null ? Number(orderObj.total) : null,
      responseSeconds: diffSeconds(orderObj?.created_at, orderObj?.confirmed_at),
      cycleSeconds: diffSeconds(orderObj?.created_at, orderObj?.updated_at),
      q1: r.q1_app_loading_speed,
      q2: r.q2_product_selection_ease,
      q3: r.q3_menu_navigation_ease,
      q4: r.q4_order_accuracy,
      q5: r.q5_payment_address_accuracy,
      q6: r.q6_order_tracking_visibility,
      q7: r.q7_communication_need,
      q8: r.q8_delivery_timeliness,
      q9: r.q9_app_vs_phone_speed,
      q10: r.q10_overall_satisfaction,
      q11: r.q11_recommendation_likelihood,
      comment: r.comment,
    };
  });

  const restaurants = (rawRestaurants ?? []).map((rest) => ({
    id: rest.id,
    name: rest.name ?? 'Sin nombre',
  }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold" style={{ color: 'var(--ink)' }}>
          Encuestas de Satisfacción (Post-Test)
        </h1>
        <p className="text-sm mt-1" style={{ color: 'var(--ink-secondary)' }}>
          Resultados en vivo de las 5 dimensiones (11 ítems Likert 1–5) con exportación CSV para Excel y SPSS.
        </p>
      </div>

      <SurveysManager reviews={rows} restaurants={restaurants} />
    </div>
  );
}
