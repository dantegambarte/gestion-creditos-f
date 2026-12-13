import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { SkeletonModule } from 'primeng/skeleton';
import { Subject, of } from 'rxjs';
import { catchError, map, switchMap, tap } from 'rxjs/operators';
import { AppError } from '../../../../../core/models/app-error';
import { FormatService } from '../../../../../core/services/format.service';
import { ErrorStateComponent } from '../../../../../shared/states/error-state/error-state.component';
import {
  LegendItem,
  agingSlices,
  collectedSlices,
  debtSlices,
  legendItems,
  profitSlices,
} from './loans-profitability-charts';
import {
  bucketLabel,
  periodLabel,
  rangeFor,
  seriesGroupBy,
  shiftAnchor,
} from './loans-profitability-period';
import {
  LoansProfitabilityReport,
  ProfitDateRange,
  ProfitGranularity,
  ProfitGroupBy,
} from './loans-profitability.model';
import { LoansProfitabilityService } from './loans-profitability.service';

/** Un gráfico de composición listo para mostrar (barra apilada, progreso o barras). */
interface PieView {
  id: 'collected' | 'debt' | 'profit' | 'aging';
  title: string;
  subtitle: string;
  emptyText: string;
  empty: boolean;
  /** Monto más grande, para medir las barras del atraso contra él. */
  max: number;
  legend: LegendItem[];
}

/** Fila de la tabla de evolución. */
interface SeriesView {
  key: string;
  label: string;
  disbursed: number;
  disbursedCount: number;
  capital: number;
  interest: number;
  penalty: number;
  renewals: number;
  profit: number;
}

/**
 * Rentabilidad de préstamos (vpsClaudio): lo prestado, la ganancia esperada y la
 * obtenida en un solo lugar, con gráficos de composición y filtros por día, semana,
 * mes o año. La cartera activa es a hoy; el resto depende del período elegido.
 */
@Component({
  selector: 'app-loans-profitability-report',
  imports: [SkeletonModule, ErrorStateComponent],
  templateUrl: './loans-profitability-report.component.html',
})
export class LoansProfitabilityReportComponent implements OnInit {
  private readonly service = inject(LoansProfitabilityService);
  readonly fmt = inject(FormatService);

  readonly GRANULARITIES: { id: ProfitGranularity; label: string }[] = [
    { id: 'day', label: 'Día' },
    { id: 'week', label: 'Semana' },
    { id: 'month', label: 'Mes' },
    { id: 'year', label: 'Año' },
  ];
  private readonly GROUP_LABELS: Record<ProfitGroupBy, string> = {
    day: 'por día',
    week: 'por semana',
    month: 'por mes',
    year: 'por año',
  };
  readonly granularity = signal<ProfitGranularity>('month');
  readonly anchor = signal<Date>(new Date());
  readonly report = signal<LoansProfitabilityReport | null>(null);
  readonly loading = signal(false);
  readonly error = signal<AppError | null>(null);

  readonly periodLabel = computed(() => periodLabel(this.granularity(), this.anchor()));
  readonly groupLabel = computed(() => this.GROUP_LABELS[seriesGroupBy(this.granularity())]);

  /** Prestado + ganancia esperada de los préstamos activos. */
  readonly portfolioTotal = computed(() => {
    const p = this.report()?.portfolio;
    return p ? p.capitalLent + p.interestExpected : 0;
  });

  readonly pies = computed<PieView[]>(() => {
    const r = this.report();
    if (!r) return [];
    const pie = (
      id: PieView['id'],
      title: string,
      subtitle: string,
      emptyText: string,
      slices: ReturnType<typeof collectedSlices>,
    ): PieView => ({
      id,
      title,
      subtitle,
      emptyText,
      empty: slices.every((s) => !s.value),
      max: Math.max(0, ...slices.map((s) => s.value || 0)),
      legend: legendItems(slices),
    });
    return [
      pie(
        'collected',
        'Cobrado en el período',
        'Cómo se reparte lo que entró',
        'Sin cobros en el período.',
        collectedSlices(r),
      ),
      pie(
        'debt',
        'Lo que te deben hoy',
        'Préstamos activos',
        'No hay saldo pendiente.',
        debtSlices(r),
      ),
      pie(
        'profit',
        'Interés de los préstamos activos',
        'Cuánto del interés pactado ya se cobró',
        'No hay interés pactado.',
        profitSlices(r),
      ),
      pie(
        'aging',
        'Capital en la calle por atraso',
        'Según la cuota impaga más vieja de cada préstamo',
        'No hay capital en la calle.',
        agingSlices(r),
      ),
    ];
  });

  readonly seriesRows = computed<SeriesView[]>(() => {
    const r = this.report();
    if (!r) return [];
    return r.series.map((s) => ({
      key: s.periodStart,
      label: bucketLabel(r.groupBy, s.periodStart),
      disbursed: s.disbursed,
      disbursedCount: s.disbursedCount,
      capital: s.capital,
      interest: s.interest,
      penalty: s.penalty,
      renewals: s.renewals,
      profit: s.interest + s.penalty + s.renewals,
    }));
  });

  private readonly request$ = new Subject<{ range: ProfitDateRange; groupBy: ProfitGroupBy }>();

  constructor() {
    // switchMap: si se cambia de período antes de que llegue la respuesta, se
    // descarta la anterior.
    this.request$
      .pipe(
        tap(() => {
          this.loading.set(true);
          this.error.set(null);
        }),
        switchMap(({ range, groupBy }) =>
          this.service.getReport(range, groupBy).pipe(
            map((report) => ({ report, error: null as AppError | null })),
            catchError((error: AppError) => of({ report: null, error })),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe(({ report, error }) => {
        this.loading.set(false);
        this.error.set(error);
        this.report.set(report);
      });
  }

  ngOnInit(): void {
    this.load();
  }

  /** Cambia entre día, semana, mes y año, sobre la fecha que se está viendo. */
  setGranularity(granularity: ProfitGranularity): void {
    this.granularity.set(granularity);
    this.load();
  }

  /** Período anterior (-1) o siguiente (+1). */
  shift(step: number): void {
    this.anchor.set(shiftAnchor(this.granularity(), this.anchor(), step));
    this.load();
  }

  /** Vuelve al período que contiene a hoy. */
  goToday(): void {
    this.anchor.set(new Date());
    this.load();
  }

  /** Porcentaje con un decimal y coma: 81,8%. */
  formatPercent(value: number): string {
    return `${value.toLocaleString('es-AR', { maximumFractionDigits: 1 })}%`;
  }

  /**
   * Parte sobre el total, en porcentaje con un decimal ("—" si el total es 0).
   * @param part - monto parcial
   * @param whole - total
   */
  share(part: number, whole: number): string {
    return whole > 0 ? this.formatPercent(Math.round((part / whole) * 1000) / 10) : '—';
  }

  /**
   * Ancho de una barra del atraso, en % del tramo más grande (redondeado).
   * @param value - monto del tramo
   * @param max - monto del tramo más grande
   */
  barWidth(value: number, max: number): string {
    return max > 0 ? `${Math.round((value / max) * 100)}%` : '0%';
  }

  /** Pide el reporte del período elegido, con la agrupación que le corresponde. */
  private load(): void {
    this.request$.next({
      range: rangeFor(this.granularity(), this.anchor()),
      groupBy: seriesGroupBy(this.granularity()),
    });
  }
}
