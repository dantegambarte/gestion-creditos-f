import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MessageService } from 'primeng/api';
import { Observable, Subject, of } from 'rxjs';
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
  readonly loadingWeek = signal(false);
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
    return !this.loadingSalary() && !this.loadingWeek() && this.total() > 0;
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
    this.open(this.fromSaved('pay', liq));
    // La guardada no se mueve sola a la semana actual.
    if (liq.salaryWeekStart) this.setSavedWeek(liq.salaryWeekStart);
    this.readSalary();
    if (liq.salaryAmount > 0) this.readSavedWeek(liq.id);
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
        this.handleError(err, request.kind);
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
      const request = this.request();
      if (opened !== this.opened || !request) return;
      this.loadingSalary.set(false);
      this.salaryUnknown.set(amount === null);
      // Una guardada con sueldo se actualiza; en el resto el sueldo se ofrece.
      if (!request.draft && request.includedSalary > 0) this.applyCurrentSalary(request, amount);
      else this.salaryOffer.set(amount ?? 0);
    });
  }

  /**
   * El back vuelve a leer el sueldo al pagar, así que se confirma con el vigente.
   * Sin dato o sin sueldo vigente queda el guardado y decide el back.
   */
  private applyCurrentSalary(request: ConfirmRequest, current: number | null): void {
    const before = request.includedSalary;
    if (!current || current === before) return;
    this.request.set({
      ...request,
      includedSalary: current,
      baseTotal: round2(request.commissionsTotal + current),
      salaryChange: { before, now: current },
    });
  }

  private setSavedWeek(week: string): void {
    this.salaryWeek.set(week);
    this.keepWeek = true;
  }

  /**
   * La fila del listado pudo quedar vieja: la semana guardada se toma del
   * detalle, para no revertir la que cambió otro Admin.
   */
  private readSavedWeek(id: string): void {
    const opened = this.opened;
    const stillOpen = () => opened === this.opened && !!this.request();
    this.loadingWeek.set(true);
    this.api
      .getLiquidation(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (detail) => {
          if (!stillOpen()) return;
          this.loadingWeek.set(false);
          const week = detail.salaryWeekStart ?? null;
          this.request.update((r) => ({ ...r!, savedSalaryWeek: week }));
          if (week) this.setSavedWeek(week);
        },
        error: () => {
          if (!stillOpen()) return;
          // Sin la semana vigente no se puede mostrar lo que se va a pagar.
          this.request.set(null);
          this.msg.add({
            severity: 'error',
            summary: 'Error',
            detail: 'No pudimos cargar la liquidación. Reintentá.',
            life: 6000,
          });
        },
      });
  }

  private open(request: ConfirmRequest): void {
    if (this.busy()) return;
    this.opened++;
    this.keepWeek = false;
    this.loadingWeek.set(false);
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
    return this.api.payLiquidation(request.liquidationId!, {
      ...payment,
      ...(this.addSalary() ? { includeSalary: true } : {}),
      ...week,
    });
  }
}
