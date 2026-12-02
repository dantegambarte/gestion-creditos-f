import {
  Component,
  ElementRef,
  EventEmitter,
  Input,
  OnChanges,
  OnDestroy,
  OnInit,
  Output,
  SimpleChanges,
  ViewChild,
  inject,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { CalendarModule } from 'primeng/calendar';
import { DialogModule } from 'primeng/dialog';
import { DropdownModule } from 'primeng/dropdown';
import { InputNumberModule } from 'primeng/inputnumber';
import { InputTextModule } from 'primeng/inputtext';
import { InputTextareaModule } from 'primeng/inputtextarea';
import { RadioButtonModule } from 'primeng/radiobutton';
import { Subject, catchError, finalize, of, switchMap, takeUntil } from 'rxjs';
import { AppError } from '../../../../core/models/app-error';
import { DateService } from '../../../../core/services/date.service';
import { FormatService } from '../../../../core/services/format.service';
import { CashRegisterService } from '../../cash-register/cash-register.service';
import { CashStatusService } from '../../cash-register/cash-status.service';
import { CashSession, CashSessionSnapshot } from '../../models/cash-session.model';
import { ExpenseCategory } from '../../models/interface/expenses';
import { ExpenseCategoryManagerComponent } from '../expense-category-manager/expense-category-manager.component';
import { Expense, ExpenseCreatePayload } from '../expense.model';
import { ExpensesService } from '../expenses.service';

/** Largo mínimo del motivo de anulación, sin espacios de los bordes (back #172). */
export const CANCEL_REASON_MIN = 3;
/** Largo máximo del motivo de anulación, sin espacios de los bordes (back #172). */
export const CANCEL_REASON_MAX = 255;

@Component({
  selector: 'app-expense-side-panel',
  imports: [
    FormsModule,
    ButtonModule,
    CalendarModule,
    DialogModule,
    DropdownModule,
    InputNumberModule,
    InputTextModule,
    InputTextareaModule,
    RadioButtonModule,
    ExpenseCategoryManagerComponent,
  ],
  templateUrl: './expense-side-panel.component.html',
})
export class ExpenseSidePanelComponent implements OnInit, OnChanges, OnDestroy {
  private destroy$ = new Subject<void>();
  private readonly svc = inject(ExpensesService);
  private readonly cashRegisterSvc = inject(CashRegisterService);
  private readonly cashStatusSvc = inject(CashStatusService);
  private readonly msg = inject(MessageService);
  readonly fmt = inject(FormatService);
  private readonly dateSvc = inject(DateService);

  /** Si true, muestra el panel de gestión de categorías en lugar del formulario. */
  @Input() showCats = false;
  /** Gasto a editar. null = modo creación. */
  @Input() expense: Expense | null = null;
  /** Categorías activas disponibles para el formulario y el filtro. */
  @Input() categories: ExpenseCategory[] = [];

  /**
   * Estado de caja ya cargado por el padre (ej. cash-register.component, que
   * lo mantiene en signals propios). Si se provee (incluso `null`), el panel
   * lo usa directamente y se salta su propio fetch de getActiveSession /
   * getSessionSnapshot / getCashAccounts — evita pedir lo mismo dos veces en
   * la misma carga de página. `undefined` (default) = no provisto, el panel
   * lo pide por su cuenta (caso de uso standalone en /admin/expenses).
   */
  @Input() activeSessionOverride?: CashSession | null;
  @Input() sessionSnapshotOverride?: CashSessionSnapshot | null;
  @Input() generalCashBalanceOverride?: number | null;

  /** Stats del período para el resumen en el footer del panel. */
  @Input() periodTotal = 0;
  @Input() totalCount = 0;
  @Input() periodMax: Expense | null = null;
  @Input() periodMostFrequent = '';
  @Input() showStats = false;

  @ViewChild('transferRefField') transferRefField?: ElementRef<HTMLElement>;

  /** Emite cuando el usuario cierra el panel con el botón X. */
  @Output() closed = new EventEmitter<void>();
  /** Emite tras crear o editar un gasto con éxito. El padre recarga la lista. */
  @Output() saved = new EventEmitter<void>();
  /** Emite tras anular un gasto con éxito. El padre recarga la lista. */
  @Output() cancelled = new EventEmitter<void>();
  /** Emite tras crear o cambiar el estado de una categoría. El padre recarga categorías. */
  @Output() categoriesChanged = new EventEmitter<void>();

  // ── Formulario ──────────────────────────────────────────────────
  createAmount: number | null = null;
  createDescription = '';
  createPaymentMethod: 'CASH' | 'TRANSFER' = 'CASH';
  createTransferRef = '';
  createCategoryId: string | null = null;
  createExpenseDate: string = this.todayIso();
  createSource: 'DAILY' | 'COMPANY' = 'DAILY';
  createError = '';
  /** Efectivo disponible en la caja activa de la jornada (null = no cargó aún). */
  dailyAvailable: number | null = null;
  /**
   * True si hay una caja operativa OPEN. Si es false, "Caja del día" no es una
   * opción válida. Default optimista en true: hasta que loadAvailableAmounts()
   * resuelva, asumimos que puede existir sesión (evita forzar COMPANY de
   * arranque si el diálogo abre antes de que la llamada a getActiveSession
   * complete).
   */
  hasActiveSession = true;
  /** Saldo actual de Caja General (cuenta GENERAL_CASH). */
  generalAvailable: number | null = null;
  editingExpenseId: string | null = null;
  saving = false;
  // ── Anulación (baja lógica con motivo, back #172) ────────────────
  showConfirmCancel = false;
  cancellingId: string | null = null;
  cancelling = false;
  /** Motivo de la anulación: el gasto no se borra, queda anulado con el motivo (back #172). */
  cancelReason = '';
  /** Límite del textarea (el template no ve las constantes del módulo). */
  readonly cancelReasonMax = CANCEL_REASON_MAX;

  /** El back exige un motivo de CANCEL_REASON_MIN a CANCEL_REASON_MAX caracteres, recortado. */
  get canConfirmCancel(): boolean {
    const len = this.cancelReason.trim().length;
    return !this.cancelling && len >= CANCEL_REASON_MIN && len <= CANCEL_REASON_MAX;
  }

  readonly todayDate: Date = this.dateSvc.startOfToday();

  readonly paymentMethodOptions = [
    { label: 'Efectivo', value: 'CASH' },
    { label: 'Transferencia', value: 'TRANSFER' },
  ];

  readonly sourceOptions = [
    { label: 'Caja del día', value: 'DAILY' },
    { label: 'Caja General', value: 'COMPANY' },
  ];

  /** Indica si el formulario está en modo edición. */
  get isEditMode(): boolean {
    return !!this.editingExpenseId;
  }

  get categoryOptions(): { label: string; value: string | null }[] {
    return this.categories
      .filter((c) => c.active)
      .map((c) => ({ label: c.name, value: c.id as string | null }));
  }

  get createCategoryOptions(): { label: string; value: string | null }[] {
    return [{ label: 'Sin categoría', value: null }, ...this.categoryOptions];
  }

  ngOnInit(): void {
    if (this.activeSessionOverride !== undefined) {
      this.applySessionOverride();
    } else {
      this.loadActiveSessionInfo();
    }
    if (this.generalCashBalanceOverride !== undefined) {
      this.generalAvailable = this.generalCashBalanceOverride;
    } else {
      this.loadGeneralAvailable();
    }
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['expense']) {
      if (this.expense) {
        this.populateFromExpense(this.expense);
      } else {
        this.resetForm();
      }
    }
    if (changes['activeSessionOverride'] || changes['sessionSnapshotOverride']) {
      this.applySessionOverride();
    }
    if (changes['generalCashBalanceOverride']) {
      this.generalAvailable = this.generalCashBalanceOverride ?? null;
    }
  }

  /**
   * Aplica el estado de caja provisto por el padre (ver activeSessionOverride).
   * Resincroniza createSource en cada actualización (no solo cuando pasa a
   * sin-sesión) porque el override puede llegar en `null` en el primer change
   * detection (antes de que resuelva el fetch real del padre) y corregirse
   * recién después — si solo forzáramos COMPANY al quedar sin sesión, nunca
   * volveríamos a DAILY cuando la sesión real aparece.
   */
  private applySessionOverride(): void {
    this.hasActiveSession = !!this.activeSessionOverride;
    this.dailyAvailable = this.sessionSnapshotOverride?.expected.cash ?? null;
    if (!this.isEditMode) {
      this.createSource = this.hasActiveSession ? 'DAILY' : 'COMPANY';
    }
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  /** Cierra el panel emitiendo el evento al padre. */
  close(): void {
    this.closed.emit();
  }

  /**
   * Al elegir "Transferencia" aparece el campo Referencia debajo del fold
   * visible en mobile. Lo llevamos a la vista para que el usuario note el
   * cambio (en desktop el panel suele entrar completo, no hace nada visible).
   */
  onTransferSelected(): void {
    setTimeout(() => {
      // behavior: 'auto' (no smooth) — el scroll animado deja al elemento en
      // una posición intermedia inconsistente para checks de visibilidad
      // automatizados (Cypress calcula occlusion a mitad de la animación).
      this.transferRefField?.nativeElement.scrollIntoView({
        behavior: 'auto',
        block: 'center',
      });
    });
  }

  /** Resetea el formulario al estado de creación. */
  resetForm(): void {
    this.editingExpenseId = null;
    this.createAmount = null;
    this.createDescription = '';
    this.createPaymentMethod = 'CASH';
    this.createTransferRef = '';
    this.createCategoryId = null;
    this.createExpenseDate = this.todayIso();
    this.createSource = this.hasActiveSession ? 'DAILY' : 'COMPANY';
    this.createError = '';
  }

  /**
   * Envía el formulario: crea o actualiza según el modo activo.
   * Crear o editar un gasto de la caja del día exige caja operativa abierta
   * (falla cerrado ante error); Caja General (COMPANY) no la consulta.
   */
  submitCreate(): void {
    if (!this.createAmount || this.createAmount <= 0 || !this.createDescription.trim()) return;

    this.saving = true;
    this.createError = '';

    // Caja General (COMPANY) no depende de la caja operativa del día.
    if (this.createSource === 'COMPANY') {
      this.processSubmit();
      return;
    }

    const action = this.isEditMode ? 'editar gastos' : 'crear gastos';
    this.cashStatusSvc
      .checkAction(action, `No puedes ${action} de la caja del día. No hay caja operativa abierta.`)
      .pipe(takeUntil(this.destroy$))
      .subscribe((block) => {
        if (block) {
          this.saving = false;
          this.msg.add(block);
          return;
        }
        this.processSubmit();
      });
  }

  /**
   * Ejecuta la actualización o la creación según el modo activo.
   */
  private processSubmit(): void {
    if (this.isEditMode) {
      this.processUpdateExpense();
      return;
    }
    this.processCreateExpense();
  }

  /**
   * Abre el diálogo de anulación para el gasto en edición.
   */
  openCancelDialog(): void {
    if (!this.editingExpenseId) return;
    this.cancellingId = this.editingExpenseId;
    this.cancelReason = '';
    this.showConfirmCancel = true;
  }

  /**
   * Anula el gasto confirmado con el motivo ingresado. Si el back lo rechaza, el
   * diálogo queda abierto con el motivo para reintentar o volver.
   */
  confirmCancel(): void {
    if (!this.cancellingId || !this.canConfirmCancel) return;
    this.cancelling = true;
    this.svc
      .cancel(this.cancellingId, this.cancelReason.trim())
      .pipe(
        takeUntil(this.destroy$),
        finalize(() => (this.cancelling = false)),
      )
      .subscribe({
        next: () => {
          this.showConfirmCancel = false;
          this.cancellingId = null;
          this.cancelReason = '';
          this.resetForm();
          this.msg.add({
            severity: 'success',
            summary: 'Anulado',
            detail: 'Gasto anulado.',
          });
          this.cancelled.emit();
        },
        error: (err: AppError) => {
          this.msg.add({
            severity: 'error',
            summary: 'Error',
            detail: err.message ?? 'No se pudo anular.',
          });
        },
      });
  }

  private processCreateExpense(): void {
    const payload: ExpenseCreatePayload = {
      amount: this.createAmount!,
      description: this.createDescription.trim(),
      paymentMethod: this.createPaymentMethod,
      expenseDate: this.createExpenseDate || undefined,
    };
    if (this.createPaymentMethod === 'TRANSFER' && this.createTransferRef.trim()) {
      payload.transferReference = this.createTransferRef.trim();
    }
    if (this.createCategoryId) {
      payload.categoryId = this.createCategoryId;
    }
    payload.source = this.createSource;

    this.svc
      .create(payload)
      .pipe(
        takeUntil(this.destroy$),
        finalize(() => (this.saving = false)),
      )
      .subscribe({
        next: () => {
          this.resetForm();
          // Si el padre provee el estado de caja (override), su propio
          // refresh tras el evento "saved" actualiza estos @Input y dispara
          // ngOnChanges → applySessionOverride(). Si no, lo pedimos acá.
          if (this.activeSessionOverride === undefined) {
            this.loadActiveSessionInfo();
          }
          if (this.generalCashBalanceOverride === undefined) {
            this.loadGeneralAvailable();
          }
          this.msg.add({
            severity: 'success',
            summary: 'Gasto registrado',
            detail: 'El gasto fue registrado correctamente.',
          });
          this.saved.emit();
        },
        error: (err: AppError) => {
          this.createError = err.message ?? 'No se pudo registrar el gasto.';
        },
      });
  }

  /** Actualiza el gasto actualmente en edición. */
  private processUpdateExpense(): void {
    if (!this.editingExpenseId) {
      this.saving = false;
      return;
    }

    const payload: ExpenseCreatePayload = {
      amount: this.createAmount!,
      description: this.createDescription.trim(),
      paymentMethod: this.createPaymentMethod,
      expenseDate: this.createExpenseDate || undefined,
    };
    if (this.createPaymentMethod === 'TRANSFER' && this.createTransferRef.trim()) {
      payload.transferReference = this.createTransferRef.trim();
    }
    if (this.createCategoryId) {
      payload.categoryId = this.createCategoryId;
    }

    this.svc
      .update(this.editingExpenseId, payload)
      .pipe(
        takeUntil(this.destroy$),
        finalize(() => (this.saving = false)),
      )
      .subscribe({
        next: () => {
          this.msg.add({
            severity: 'success',
            summary: 'Gasto actualizado',
            detail: 'Los cambios se guardaron correctamente.',
          });
          this.resetForm();
          this.saved.emit();
        },
        error: (err: AppError) => {
          this.createError = err.message ?? 'No se pudo actualizar el gasto.';
        },
      });
  }

  private populateFromExpense(expense: Expense): void {
    this.editingExpenseId = expense.id;
    this.createAmount = expense.amount;
    this.createDescription = expense.description;
    this.createPaymentMethod = expense.paymentMethod;
    this.createTransferRef = expense.transferReference ?? '';
    this.createCategoryId = expense.categoryId;
    this.createExpenseDate = (expense.expenseDate || '').split('T')[0] || this.todayIso();
    this.createSource = expense.source;
    this.createError = '';
  }

  /**
   * Carga el efectivo disponible en la caja activa y el saldo de Caja General,
   * para mostrarlos como referencia bajo el selector de "Origen del gasto".
   * Si no hay caja activa, fuerza el origen a Caja General (única opción viable).
   */
  /**
   * Pide la sesión activa y su snapshot directamente (caso standalone, sin
   * activeSessionOverride provisto por el padre).
   */
  private loadActiveSessionInfo(): void {
    this.cashRegisterSvc
      .getActiveSession()
      .pipe(
        switchMap((session) => {
          this.hasActiveSession = !!session;
          if (!session) this.createSource = 'COMPANY';
          return session ? this.cashRegisterSvc.getSessionSnapshot(session.id) : of(null);
        }),
        catchError(() => of(null)),
        takeUntil(this.destroy$),
      )
      .subscribe((snapshot) => {
        this.dailyAvailable = snapshot?.expected.cash ?? null;
      });
  }

  /** Pide el saldo de Caja General directamente (caso standalone). */
  private loadGeneralAvailable(): void {
    this.cashRegisterSvc
      .getCashAccounts()
      .pipe(
        catchError(() => of([])),
        takeUntil(this.destroy$),
      )
      .subscribe((accounts) => {
        const general = accounts.find((a) => a.type === 'GENERAL_CASH');
        this.generalAvailable = general?.current_balance ?? null;
      });
  }

  private todayIso(): string {
    return this.dateSvc.toLocalIso(new Date());
  }
}
