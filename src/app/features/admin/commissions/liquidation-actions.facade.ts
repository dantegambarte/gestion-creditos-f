import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MessageService } from 'primeng/api';
import { Observable, Subject, forkJoin, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';

import { AppError } from '../../../core/models/app-error';
import { AdminLiquidation, LiquidationPayment, PaymentMethod } from '../models/commission.model';
import { round2 } from './commission-money';
import { CommissionsService } from './commissions.service';
import { currentSalaryWeek } from './salary-week';

/** Liquidación todavía no guardada, armada con lo seleccionado. */
export interface NewLiquidation {
  userId: string;
  userName: string;
  commissionIds: string[];
  commissionsTotal: number;
  salaryAmount: number;
  includeSalary: boolean;
  salaryUnknown: boolean;
  salaryWeek: string;
  /** El Admin eligió la semana: no se recalcula. */
  weekPicked: boolean;
}

/** Lo que se muestra en la confirmación de pago o cancelación. */
export interface ConfirmRequest {
  kind: 'pay' | 'cancel';
  /** null cuando se liquida directo, sin guardar antes. */
  liquidationId: string | null;
  userId: string;
  draft: NewLiquidation | null;
  userName: string;
  commissionsCount: number;
  commissionsTotal: number;
  /** Sueldo que ya está incluido. */
  includedSalary: number;
  /** El sueldo cambió desde que se guardó la liquidación. */
  salaryChange?: { before: number; now: number };
  /** Sueldo guardado que ya no se puede pagar: el empleado no tiene sueldo vigente. */
  salaryDropped?: number;
  /** Semana que ya tenía guardada la liquidación. */
  savedSalaryWeek?: string | null;
  /** Total sin agregar sueldo. */
  baseTotal: number;
}

/** 409 que dejan la pantalla desactualizada: se recarga y no se reintenta. */
const STALE_CODES = ['TOTAL_CHANGED', 'COMMISSION_NOT_AVAILABLE', 'LIQUIDATION_NOT_PENDING'];

/**
 * Sin status (timeout), sin red o 5xx: el back pudo haber aplicado la operación.
 * @param {AppError} err - error normalizado
 */
export function isUnknownResult(err: AppError): boolean {
  return !err.status || err.status >= 500;
}

const CHANGED_MESSAGE =
  'La liquidación cambió desde que la abriste. Revisá los datos y confirmá de nuevo.';
const INVALID_WEEK_MESSAGE = 'La semana del sueldo elegida no es válida. Elegí otra.';
/** Lo que se compara para saber si otro Admin tocó la liquidación. */
const WATCHED = [
  'status',
  'salaryAmount',
  'salaryWeekStart',
  'commissionsTotal',
  'commissionsCount',
  'totalPaid',
] as const;

/** Los ids de las comisiones sin importar el orden. */
function commissionKey(liq: AdminLiquidation): string {
  return (liq.commissions ?? [])
    .map((c) => c.id)
    .sort()
    .join();
}

/**
 * Rechazo de la semana del sueldo: express-validator lo manda en `errors[]` con
 * un mensaje genérico; el servicio, en `message`.
 * @param {AppError} err - error normalizado
 */
function isSalaryWeekRejection(err: AppError): boolean {
  if (err.status !== 400) return false;
  const errors = Array.isArray(err.errors) ? (err.errors as { field?: string }[]) : [];
  return (
    errors.some((e) => e.field === 'salary_week_start') ||
    !!err.message?.includes('salary_week_start')
  );
}

/** Confirmación de pago y cancelación, y manejo común de errores (#243). */
@Injectable()
export class LiquidationActionsFacade {
  private readonly api = inject(CommissionsService);
  private readonly msg = inject(MessageService);
  private readonly destroyRef = inject(DestroyRef);

  /** Avisa que los datos cambiaron en el back y hay que recargar. */
  readonly changed$ = new Subject<void>();
  /** Avisa que la selección pudo quedar guardada al liquidar en el momento. */
  readonly draftSent$ = new Subject<NewLiquidation>();

  readonly request = signal<ConfirmRequest | null>(null);
  /** Sueldo que se puede agregar en la confirmación; 0 si no corresponde. */
  readonly salaryOffer = signal(0);
  readonly loadingSalary = signal(false);
  readonly addSalary = signal(false);
  readonly paymentMethod = signal<PaymentMethod>('CASH');
  readonly transferReference = signal('');
  readonly reason = signal('');
  readonly salaryUnknown = signal(false);
  readonly busy = signal(false);
  readonly salaryWeek = signal(currentSalaryWeek());
  /** Leyendo el detalle vigente de una guardada: todavía no se puede confirmar. */
  readonly loadingSaved = signal(false);
  /** La guardada tal como se está mostrando. */
  private shown: AdminLiquidation | null = null;
  /** Semana elegida o ya guardada: no se mueve sola. */
  private keepWeek = false;
  /** Cuenta las confirmaciones abiertas, para descartar respuestas atrasadas. */
  private opened = 0;

  readonly salaryAmount = computed(() =>
    this.addSalary() ? this.salaryOffer() : (this.request()?.includedSalary ?? 0),
  );
  readonly total = computed(() =>
    round2((this.request()?.baseTotal ?? 0) + (this.addSalary() ? this.salaryOffer() : 0)),
  );
  readonly canConfirm = computed(() => {
    const request = this.request();
    if (!request || this.busy()) return false;
    if (request.kind === 'cancel') return !!this.reason().trim();
    return !this.loadingSalary() && !this.loadingSaved() && this.total() > 0;
  });

  /** @param {NewLiquidation} draft - selección a pagar en el momento */
  openPayNew(draft: NewLiquidation): void {
    const included = draft.includeSalary ? draft.salaryAmount : 0;
    this.open({
      kind: 'pay',
      liquidationId: null,
      userId: draft.userId,
      draft,
      userName: draft.userName,
      commissionsCount: draft.commissionIds.length,
      commissionsTotal: draft.commissionsTotal,
      includedSalary: included,
      baseTotal: round2(draft.commissionsTotal + included),
    });
    if (!draft.includeSalary) this.salaryOffer.set(draft.salaryAmount);
    this.salaryUnknown.set(draft.salaryUnknown);
    this.salaryWeek.set(draft.salaryWeek);
    this.keepWeek = draft.weekPicked;
  }

  /** @param {AdminLiquidation} liq - pendiente a pagar */
  openPay(liq: AdminLiquidation): void {
    if (this.busy()) return;
    this.open(this.fromSaved('pay', liq));
    // La guardada no se mueve sola a la semana actual.
    if (liq.salaryWeekStart) this.setSavedWeek(liq.salaryWeekStart);
    this.loadSaved(liq);
  }

  /** Vuelve a leer el sueldo desde la confirmación de pago. */
  retrySalary(): void {
    if (this.salaryUnknown() && !this.busy()) this.readSalary();
  }

  /** @param {AdminLiquidation} liq - pendiente a cancelar */
  openCancel(liq: AdminLiquidation): void {
    this.open(this.fromSaved('cancel', liq));
  }

  /**
   * Sueldo semanal vigente: 0 si el empleado no tiene (404 o inactivo) y null
   * si no se pudo leer.
   * @param {string} userId - empleado
   */
  salaryOf(userId: string): Observable<number | null> {
    return this.api.getSalary(userId).pipe(
      map((s) => (s.active === false ? 0 : s.weeklyAmount)),
      catchError((err: AppError) => of(err.status === 404 ? 0 : null)),
      takeUntilDestroyed(this.destroyRef),
    );
  }

  close(): void {
    if (!this.busy()) this.request.set(null);
  }

  /** @param {boolean} value - agregar el sueldo al pago */
  setAddSalary(value: boolean): void {
    if (value && !this.keepWeek) this.salaryWeek.set(currentSalaryWeek());
    this.addSalary.set(value);
  }

  /** @param {string} week - lunes de la semana del sueldo */
  setSalaryWeek(week: string): void {
    if (this.busy()) return;
    this.keepWeek = true;
    this.salaryWeek.set(week);
  }

  /** @param {PaymentMethod} value - medio de pago */
  setPaymentMethod(value: PaymentMethod): void {
    this.paymentMethod.set(value);
  }

  /** @param {string} value - referencia de la transferencia */
  setTransferReference(value: string): void {
    this.transferReference.set(value);
  }

  /** @param {string} value - motivo de cancelación */
  setReason(value: string): void {
    this.reason.set(value);
  }

  notifyChanged(): void {
    this.changed$.next();
  }

  /** Ejecuta lo confirmado; ignora clics repetidos mientras hay un pedido en curso. */
  confirm(): void {
    const request = this.request();
    if (!request || !this.canConfirm()) return;
    this.busy.set(true);
    if (request.kind === 'pay' && !request.draft) this.verifyAndPay(request);
    else this.send(request);
  }

  /**
   * Antes de pagar una guardada se vuelve a leer: un cambio con el mismo total
   * (la semana, por ejemplo) pasaría el control de expected_total sin aviso.
   */
  private verifyAndPay(request: ConfirmRequest): void {
    this.reread(request, () => this.send(request));
  }

  /**
   * Relee la guardada: si cambió lo avisa y muestra lo vigente; si no, sigue.
   * @param {() => void} unchanged - qué hacer cuando está igual a lo mostrado
   */
  private reread(request: ConfirmRequest, unchanged: () => void): void {
    this.api
      .getLiquidation(request.liquidationId!)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (detail) => {
          const fresh = { ...this.shown!, ...detail };
          const same =
            WATCHED.every((key) => fresh[key] === this.shown![key]) &&
            commissionKey(fresh) === commissionKey(this.shown!);
          if (same) unchanged();
          else this.showChanged(fresh);
        },
        error: () => {
          this.busy.set(false);
          this.toast('error', 'Error', 'No pudimos verificar la liquidación. Reintentá.');
        },
      });
  }

  private send(request: ConfirmRequest): void {
    const call = request.kind === 'cancel' ? this.cancelCall(request) : this.payCall(request);
    call.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.busy.set(false);
        this.request.set(null);
        if (request.draft) this.draftSent$.next(request.draft);
        this.msg.add({
          severity: 'success',
          summary: request.kind === 'cancel' ? 'Liquidación cancelada' : 'Liquidación pagada',
          detail: request.userName,
          life: 4000,
        });
        this.notifyChanged();
      },
      error: (err: AppError) => {
        this.busy.set(false);
        if (request.draft && isUnknownResult(err)) this.draftSent$.next(request.draft);
        // El sueldo pudo cambiar tras la verificación, o la semana no es válida.
        if (isSalaryWeekRejection(err) && !request.draft) {
          this.busy.set(true);
          this.reread(request, () => {
            this.busy.set(false);
            this.toast('warn', 'Semana no válida', INVALID_WEEK_MESSAGE);
          });
        } else {
          this.handleError(err, request.kind);
        }
      },
    });
  }

  /**
   * Muestra el error y decide si hay que recargar. Nunca reintenta.
   * @param {AppError} err - error normalizado
   * @param {'pay' | 'cancel' | 'save'} action - operación que falló
   */
  handleError(err: AppError, action: 'pay' | 'cancel' | 'save'): void {
    const unknown = isUnknownResult(err);
    if (unknown) {
      const what = { pay: 'el pago', cancel: 'la cancelación', save: 'la liquidación' }[action];
      this.msg.add({
        severity: 'warn',
        summary: 'Resultado sin confirmar',
        detail: `No pudimos confirmar si se registró ${what}. Verificá en Liquidaciones antes de volver a intentar.`,
        life: 10000,
      });
    } else if (isSalaryWeekRejection(err)) {
      this.toast('warn', 'Semana no válida', INVALID_WEEK_MESSAGE);
    } else {
      this.msg.add({
        severity: err.status === 409 ? 'warn' : 'error',
        summary: err.status === 409 ? 'No se pudo completar' : 'Error',
        detail: err.message ?? 'No se pudo completar la operación.',
        life: 6000,
      });
    }
    if (unknown || (err.status === 409 && STALE_CODES.includes(err.code ?? ''))) {
      this.request.set(null);
      this.notifyChanged();
    }
  }

  private readSalary(): void {
    const userId = this.request()?.userId;
    if (!userId) return;
    const opened = this.opened;
    this.salaryUnknown.set(false);
    this.loadingSalary.set(true);
    this.salaryOf(userId).subscribe((amount) => {
      // Se pudo cerrar o abrir otra mientras llegaba el sueldo.
      if (opened === this.opened) this.applySalary(amount);
    });
  }

  private applySalary(amount: number | null): void {
    const request = this.request();
    if (!request) return;
    this.loadingSalary.set(false);
    this.salaryUnknown.set(amount === null);
    // Una guardada con sueldo se actualiza; en el resto el sueldo se ofrece.
    if (!request.draft && request.includedSalary > 0) this.applyCurrentSalary(request, amount);
    else this.salaryOffer.set(amount ?? 0);
  }

  /**
   * La fila del listado pudo quedar vieja: antes de habilitar el pago se lee la
   * liquidación y se muestra lo que dice ahora.
   */
  private loadSaved(row: AdminLiquidation, notice?: string): void {
    const opened = this.opened;
    const stillOpen = () => opened === this.opened && !!this.request();
    this.shown = row;
    this.salaryUnknown.set(false);
    this.loadingSalary.set(true);
    this.loadingSaved.set(true);
    forkJoin({
      detail: this.api.getLiquidation(row.id),
      amount: this.salaryOf(row.userId),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ detail, amount }) => {
          if (!stillOpen()) return;
          const fresh = { ...row, ...detail };
          if (fresh.status !== 'PENDING') {
            this.request.set(null);
            this.toast('warn', 'No se pudo completar', 'La liquidación ya no está pendiente.');
            this.notifyChanged();
            return;
          }
          if (notice) {
            this.toast('warn', 'Cambió la liquidación', notice);
            // El listado de atrás quedó con el total y la semana anteriores.
            this.notifyChanged();
          }
          this.shown = fresh;
          this.loadingSaved.set(false);
          this.request.set({
            ...this.fromSaved('pay', fresh),
            savedSalaryWeek: fresh.salaryWeekStart ?? null,
          });
          this.addSalary.set(false);
          this.keepWeek = false;
          if (fresh.salaryWeekStart) this.setSavedWeek(fresh.salaryWeekStart);
          else this.salaryWeek.set(currentSalaryWeek());
          this.applySalary(amount);
        },
        error: () => {
          if (!stillOpen()) return;
          // Sin los datos vigentes no se puede mostrar lo que se va a pagar.
          this.request.set(null);
          this.toast('error', 'Error', 'No pudimos cargar la liquidación. Reintentá.');
        },
      });
  }

  /** Avisa que cambió, muestra lo vigente y recarga el listado sin cerrar. */
  private showChanged(row: AdminLiquidation): void {
    this.busy.set(false);
    this.opened++;
    this.loadSaved(row, CHANGED_MESSAGE);
  }

  private toast(severity: 'warn' | 'error', summary: string, detail: string): void {
    this.msg.add({ severity, summary, detail, life: 6000 });
  }

  /**
   * El back vuelve a leer el sueldo al pagar, así que se confirma con el vigente.
   * Si el empleado ya no tiene sueldo (0), se paga sin el guardado: el back
   * respondería SALARY_NOT_AVAILABLE en cada intento. Sin dato queda el
   * guardado y decide el back.
   */
  private applyCurrentSalary(request: ConfirmRequest, current: number | null): void {
    const before = request.includedSalary;
    if (current === null || current === before) return;
    this.request.set({
      ...request,
      includedSalary: current,
      baseTotal: round2(request.commissionsTotal + current),
      ...(current === 0 ? { salaryDropped: before } : { salaryChange: { before, now: current } }),
    });
  }

  private setSavedWeek(week: string): void {
    this.salaryWeek.set(week);
    this.keepWeek = true;
  }

  private open(request: ConfirmRequest): void {
    if (this.busy()) return;
    this.opened++;
    this.keepWeek = false;
    this.loadingSaved.set(false);
    this.salaryOffer.set(0);
    this.loadingSalary.set(false);
    this.salaryUnknown.set(false);
    this.addSalary.set(false);
    this.paymentMethod.set('CASH');
    this.transferReference.set('');
    this.reason.set('');
    this.salaryWeek.set(currentSalaryWeek());
    this.request.set(request);
  }

  private fromSaved(kind: 'pay' | 'cancel', liq: AdminLiquidation): ConfirmRequest {
    return {
      kind,
      liquidationId: liq.id,
      userId: liq.userId,
      draft: null,
      userName: liq.userName,
      commissionsCount: liq.commissionsCount,
      commissionsTotal: liq.commissionsTotal,
      includedSalary: liq.salaryAmount,
      savedSalaryWeek: liq.salaryWeekStart,
      baseTotal: round2(liq.totalPaid),
    };
  }

  private cancelCall(request: ConfirmRequest): Observable<AdminLiquidation> {
    return this.api.cancelLiquidation(request.liquidationId!, this.reason().trim());
  }

  private payCall(request: ConfirmRequest): Observable<AdminLiquidation> {
    const payment: LiquidationPayment = {
      paymentMethod: this.paymentMethod(),
      expectedTotal: this.total(),
    };
    const reference = this.transferReference().trim();
    if (this.paymentMethod() === 'TRANSFER' && reference) payment.transferReference = reference;

    const salaryIncluded = request.draft ? request.draft.includeSalary : request.includedSalary > 0;
    const week = salaryIncluded || this.addSalary() ? { salaryWeekStart: this.salaryWeek() } : {};

    if (request.draft) {
      return this.api.createLiquidation({
        userId: request.draft.userId,
        commissionIds: request.draft.commissionIds,
        includeSalary: request.draft.includeSalary || this.addSalary(),
        ...week,
        payment,
      });
    }
    // Sin include_salary el back respeta lo armado; sin sueldo vigente se quita.
    const salaryChoice = this.addSalary()
      ? { includeSalary: true }
      : request.salaryDropped
        ? { includeSalary: false }
        : {};
    return this.api.payLiquidation(request.liquidationId!, {
      ...payment,
      ...salaryChoice,
      ...week,
    });
  }
}
