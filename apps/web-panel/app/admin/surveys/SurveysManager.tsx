'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Download, MessageSquare, Search, Star } from 'lucide-react';
import { createClient } from '@/utils/supabase/client';

export interface SurveyRowItem {
  id: string;
  orderId: string | null;
  createdAt: string;
  restaurantId: string | null;
  restaurantName: string;
  fulfillmentType: 'delivery' | 'pickup';
  orderTotal: number | null;
  responseSeconds: number | null;
  cycleSeconds: number | null;
  q1: number;
  q2: number;
  q3: number;
  q4: number;
  q5: number;
  q6: number;
  q7: number;
  q8: number;
  q9: number;
  q10: number;
  q11: number;
  comment: string | null;
}

interface SurveysManagerProps {
  reviews: SurveyRowItem[];
  restaurants: { id: string; name: string }[];
}

function computeRowDimensions(r: SurveyRowItem) {
  const usability = (r.q1 + r.q2 + r.q3) / 3;
  const accuracy = (r.q4 + r.q5) / 2;
  const monitoring = (r.q6 + r.q7) / 2;
  const efficiency = (r.q8 + r.q9) / 2;
  const satisfaction = (r.q10 + r.q11) / 2;
  const overall =
    (r.q1 + r.q2 + r.q3 + r.q4 + r.q5 + r.q6 + r.q7 + r.q8 + r.q9 + r.q10 + r.q11) / 11;
  return { usability, accuracy, monitoring, efficiency, satisfaction, overall };
}

function escapeCsvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  const text = String(value);
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

function formatScore(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return '—';
  return value.toFixed(2);
}

function formatShortDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat('es-PE', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export default function SurveysManager({ reviews, restaurants }: SurveysManagerProps) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);

  const [restaurantFilter, setRestaurantFilter] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedReview, setSelectedReview] = useState<SurveyRowItem | null>(null);

  // Sincronización en tiempo real cuando llegan nuevas encuestas
  useEffect(() => {
    const channel = supabase
      .channel(`admin_reviews_${Date.now()}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'reviews' },
        () => {
          router.refresh();
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [router, supabase]);

  const filteredReviews = useMemo(() => {
    return reviews.filter((r) => {
      if (restaurantFilter !== 'all' && r.restaurantId !== restaurantFilter) {
        return false;
      }
      if (searchTerm.trim()) {
        const term = searchTerm.trim().toLowerCase();
        const matchesOrder = (r.orderId ?? '').toLowerCase().includes(term);
        const matchesRest = r.restaurantName.toLowerCase().includes(term);
        const matchesComment = (r.comment ?? '').toLowerCase().includes(term);
        return matchesOrder || matchesRest || matchesComment;
      }
      return true;
    });
  }, [reviews, restaurantFilter, searchTerm]);

  const summary = useMemo(() => {
    const n = filteredReviews.length;
    if (n === 0) {
      return {
        n: 0,
        usability: null,
        accuracy: null,
        monitoring: null,
        efficiency: null,
        satisfaction: null,
        overall: null,
      };
    }

    const totals = filteredReviews.reduce(
      (acc, r) => {
        const d = computeRowDimensions(r);
        acc.usability += d.usability;
        acc.accuracy += d.accuracy;
        acc.monitoring += d.monitoring;
        acc.efficiency += d.efficiency;
        acc.satisfaction += d.satisfaction;
        acc.overall += d.overall;
        return acc;
      },
      { usability: 0, accuracy: 0, monitoring: 0, efficiency: 0, satisfaction: 0, overall: 0 },
    );

    return {
      n,
      usability: totals.usability / n,
      accuracy: totals.accuracy / n,
      monitoring: totals.monitoring / n,
      efficiency: totals.efficiency / n,
      satisfaction: totals.satisfaction / n,
      overall: totals.overall / n,
    };
  }, [filteredReviews]);

  const byRestaurant = useMemo(() => {
    const map = new Map<
      string,
      {
        name: string;
        count: number;
        usability: number;
        accuracy: number;
        monitoring: number;
        efficiency: number;
        satisfaction: number;
      }
    >();

    for (const r of filteredReviews) {
      const key = r.restaurantId ?? 'unknown';
      const d = computeRowDimensions(r);
      const existing = map.get(key);
      if (existing) {
        existing.count += 1;
        existing.usability += d.usability;
        existing.accuracy += d.accuracy;
        existing.monitoring += d.monitoring;
        existing.efficiency += d.efficiency;
        existing.satisfaction += d.satisfaction;
      } else {
        map.set(key, {
          name: r.restaurantName,
          count: 1,
          usability: d.usability,
          accuracy: d.accuracy,
          monitoring: d.monitoring,
          efficiency: d.efficiency,
          satisfaction: d.satisfaction,
        });
      }
    }

    return Array.from(map.entries())
      .map(([id, item]) => ({
        id,
        name: item.name,
        count: item.count,
        pct: filteredReviews.length > 0 ? (item.count / filteredReviews.length) * 100 : 0,
        usability: item.usability / item.count,
        accuracy: item.accuracy / item.count,
        monitoring: item.monitoring / item.count,
        efficiency: item.efficiency / item.count,
        satisfaction: item.satisfaction / item.count,
      }))
      .sort((a, b) => b.count - a.count);
  }, [filteredReviews]);

  const handleExportCsv = () => {
    const headers = [
      'review_id',
      'order_id',
      'fecha_encuesta',
      'restaurante',
      'modalidad',
      'total_soles',
      'tiempo_respuesta_seg',
      'tiempo_entrega_seg',
      'q1_usab_carga',
      'q2_usab_seleccion',
      'q3_usab_menu',
      'q4_prec_pedido',
      'q5_prec_pago_dir',
      'q6_mon_visibilidad',
      'q7_mon_sin_llamar',
      'q8_efic_puntualidad',
      'q9_efic_vs_telefono',
      'q10_sat_general',
      'q11_sat_recomendacion',
      'dim_usabilidad',
      'dim_precision',
      'dim_monitoreo',
      'dim_eficiencia',
      'dim_satisfaccion',
      'promedio_general',
      'comentario',
    ];

    const lines = [
      headers.join(','),
      ...filteredReviews.map((r) => {
        const d = computeRowDimensions(r);
        return [
          r.id,
          r.orderId ?? '',
          r.createdAt,
          r.restaurantName,
          r.fulfillmentType,
          r.orderTotal != null ? r.orderTotal.toFixed(2) : '',
          r.responseSeconds ?? '',
          r.cycleSeconds ?? '',
          r.q1,
          r.q2,
          r.q3,
          r.q4,
          r.q5,
          r.q6,
          r.q7,
          r.q8,
          r.q9,
          r.q10,
          r.q11,
          d.usability.toFixed(2),
          d.accuracy.toFixed(2),
          d.monitoring.toFixed(2),
          d.efficiency.toFixed(2),
          d.satisfaction.toFixed(2),
          d.overall.toFixed(2),
          r.comment ?? '',
        ]
          .map(escapeCsvCell)
          .join(',');
      }),
    ];

    // UTF-8 BOM para que Excel y SPSS reconozcan tildes y eñes correctamente
    const csvContent = `\uFEFF${lines.join('\r\n')}`;
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const dateStamp = new Date().toISOString().slice(0, 10);
    link.href = url;
    link.download = `encuestas_post_test_${dateStamp}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* KPIs por Dimensión */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        <div className="section-card p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-500">
            Encuestas (N)
          </p>
          <p className="text-2xl font-bold mt-1 text-gray-900 tabular-nums">
            {summary.n}
          </p>
          <p className="text-[11px] text-gray-400 mt-0.5">
            Promedio global: {formatScore(summary.overall)}
          </p>
        </div>

        <div className="section-card p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-blue-600">
            Usabilidad (Q1–Q3)
          </p>
          <p className="text-2xl font-bold mt-1 text-blue-700 tabular-nums">
            {formatScore(summary.usability)}
          </p>
          <p className="text-[11px] text-gray-400 mt-0.5">Escala 1.00 – 5.00</p>
        </div>

        <div className="section-card p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-600">
            Precisión (Q4–Q5)
          </p>
          <p className="text-2xl font-bold mt-1 text-emerald-700 tabular-nums">
            {formatScore(summary.accuracy)}
          </p>
          <p className="text-[11px] text-gray-400 mt-0.5">Escala 1.00 – 5.00</p>
        </div>

        <div className="section-card p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-violet-600">
            Monitoreo (Q6–Q7)
          </p>
          <p className="text-2xl font-bold mt-1 text-violet-700 tabular-nums">
            {formatScore(summary.monitoring)}
          </p>
          <p className="text-[11px] text-gray-400 mt-0.5">Escala 1.00 – 5.00</p>
        </div>

        <div className="section-card p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-600">
            Eficiencia (Q8–Q9)
          </p>
          <p className="text-2xl font-bold mt-1 text-amber-700 tabular-nums">
            {formatScore(summary.efficiency)}
          </p>
          <p className="text-[11px] text-gray-400 mt-0.5">Escala 1.00 – 5.00</p>
        </div>

        <div className="section-card p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-orange-600">
            Satisfacción (Q10–Q11)
          </p>
          <p className="text-2xl font-bold mt-1 text-orange-700 tabular-nums">
            {formatScore(summary.satisfaction)}
          </p>
          <p className="text-[11px] text-gray-400 mt-0.5">Escala 1.00 – 5.00</p>
        </div>
      </div>

      {/* Filtros y botón de exportación */}
      <div className="section-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[240px]">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar por pedido, restaurante o comentario..."
              className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-gray-200 bg-white focus:outline-none focus:ring-2 focus:ring-amber-400"
            />
          </div>

          <select
            value={restaurantFilter}
            onChange={(e) => setRestaurantFilter(e.target.value)}
            className="px-3 py-2 text-sm rounded-lg border border-gray-200 bg-white focus:outline-none focus:ring-2 focus:ring-amber-400"
          >
            <option value="all">Todos los restaurantes</option>
            {restaurants.map((rest) => (
              <option key={rest.id} value={rest.id}>
                {rest.name}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          disabled={filteredReviews.length === 0}
          className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
        >
          <Download className="w-4 h-4" />
          Exportar CSV (Excel / SPSS)
        </button>
      </div>

      {/* Desglose por estrato (restaurante) */}
      {byRestaurant.length > 0 && (
        <div className="section-card overflow-hidden">
          <div className="px-4 py-3 border-b border-gray-100">
            <h2 className="text-sm font-bold text-gray-900">
              Distribución por Restaurante (Estratos)
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-50 text-left text-[11px] font-semibold uppercase tracking-wider text-gray-500">
                  <th className="px-4 py-2.5">Restaurante</th>
                  <th className="px-4 py-2.5 text-right">N (%)</th>
                  <th className="px-4 py-2.5 text-right">Usabilidad</th>
                  <th className="px-4 py-2.5 text-right">Precisión</th>
                  <th className="px-4 py-2.5 text-right">Monitoreo</th>
                  <th className="px-4 py-2.5 text-right">Eficiencia</th>
                  <th className="px-4 py-2.5 text-right">Satisfacción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {byRestaurant.map((row) => (
                  <tr key={row.id} className="hover:bg-gray-50/60">
                    <td className="px-4 py-2.5 font-medium text-gray-900">{row.name}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-gray-700">
                      {row.count} ({row.pct.toFixed(1)}%)
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{row.usability.toFixed(2)}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{row.accuracy.toFixed(2)}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{row.monitoring.toFixed(2)}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{row.efficiency.toFixed(2)}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums font-semibold text-amber-700">
                      {row.satisfaction.toFixed(2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Listado detallado de respuestas */}
      <div className="section-card overflow-hidden">
        <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between">
          <h2 className="text-sm font-bold text-gray-900">
            Respuestas Registradas ({filteredReviews.length})
          </h2>
          <span className="text-xs text-gray-400">
            Haz clic en una fila para ver los 11 ítems
          </span>
        </div>

        {filteredReviews.length === 0 ? (
          <div className="py-14 px-6 text-center">
            <Star className="w-8 h-8 text-gray-300 mx-auto" />
            <p className="mt-2 text-sm font-semibold text-gray-700">
              Aún no hay encuestas registradas con estos filtros
            </p>
            <p className="mt-1 text-xs text-gray-500">
              Cuando un cliente complete la encuesta post-entrega, aparecerá aquí automáticamente.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-50 text-left text-[11px] font-semibold uppercase tracking-wider text-gray-500">
                  <th className="px-4 py-2.5">Fecha</th>
                  <th className="px-4 py-2.5">Pedido</th>
                  <th className="px-4 py-2.5">Restaurante</th>
                  <th className="px-3 py-2.5 text-right">Usab.</th>
                  <th className="px-3 py-2.5 text-right">Prec.</th>
                  <th className="px-3 py-2.5 text-right">Monit.</th>
                  <th className="px-3 py-2.5 text-right">Efic.</th>
                  <th className="px-3 py-2.5 text-right">Satisf.</th>
                  <th className="px-4 py-2.5">Comentario</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filteredReviews.map((r) => {
                  const d = computeRowDimensions(r);
                  return (
                    <tr
                      key={r.id}
                      onClick={() => setSelectedReview(r)}
                      className="hover:bg-amber-50/50 cursor-pointer transition-colors"
                    >
                      <td className="px-4 py-3 text-xs text-gray-600 whitespace-nowrap">
                        {formatShortDate(r.createdAt)}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-gray-800 whitespace-nowrap">
                        {r.orderId ? `#${r.orderId.slice(0, 8).toUpperCase()}` : '—'}
                      </td>
                      <td className="px-4 py-3 font-medium text-gray-900">
                        {r.restaurantName}
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums">{d.usability.toFixed(1)}</td>
                      <td className="px-3 py-3 text-right tabular-nums">{d.accuracy.toFixed(1)}</td>
                      <td className="px-3 py-3 text-right tabular-nums">{d.monitoring.toFixed(1)}</td>
                      <td className="px-3 py-3 text-right tabular-nums">{d.efficiency.toFixed(1)}</td>
                      <td className="px-3 py-3 text-right tabular-nums font-bold text-amber-700">
                        {d.satisfaction.toFixed(1)}
                      </td>
                      <td className="px-4 py-3 text-xs text-gray-600 max-w-[220px] truncate">
                        {r.comment ? (
                          <span className="inline-flex items-center gap-1">
                            <MessageSquare className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                            {r.comment}
                          </span>
                        ) : (
                          <span className="text-gray-300">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal detalle de los 11 ítems */}
      {selectedReview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setSelectedReview(null)}
        >
          <div
            className="w-full max-w-xl rounded-2xl bg-white p-6 shadow-xl max-h-[85vh] overflow-y-auto space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-gray-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-gray-900">
                  Detalle de Encuesta ·{' '}
                  {selectedReview.orderId
                    ? `#${selectedReview.orderId.slice(0, 8).toUpperCase()}`
                    : selectedReview.id.slice(0, 8)}
                </h3>
                <p className="text-xs text-gray-500 mt-0.5">
                  {selectedReview.restaurantName} · {formatShortDate(selectedReview.createdAt)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedReview(null)}
                className="rounded-lg border border-gray-200 px-2.5 py-1 text-xs font-semibold text-gray-600 hover:bg-gray-50 cursor-pointer"
              >
                Cerrar
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              {[
                ['Q1 · Carga de la app', selectedReview.q1],
                ['Q2 · Selección de productos', selectedReview.q2],
                ['Q3 · Menú y precios', selectedReview.q3],
                ['Q4 · Exactitud del pedido', selectedReview.q4],
                ['Q5 · Pago y dirección', selectedReview.q5],
                ['Q6 · Visibilidad de etapas', selectedReview.q6],
                ['Q7 · Sin necesidad de llamar', selectedReview.q7],
                ['Q8 · Puntualidad estimada', selectedReview.q8],
                ['Q9 · Rapidez vs. teléfono', selectedReview.q9],
                ['Q10 · Satisfacción general', selectedReview.q10],
                ['Q11 · Recomendación en Bagua', selectedReview.q11],
              ].map(([label, score]) => (
                <div
                  key={label}
                  className="flex items-center justify-between rounded-lg border border-gray-100 bg-gray-50 px-3 py-2"
                >
                  <span className="text-gray-700 font-medium">{label}</span>
                  <span className="font-bold text-amber-700 tabular-nums">{score} / 5</span>
                </div>
              ))}
            </div>

            {selectedReview.comment && (
              <div className="rounded-xl border border-gray-200 bg-gray-50 p-3">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">
                  Comentario del cliente
                </p>
                <p className="text-sm text-gray-800 mt-1">{selectedReview.comment}</p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
