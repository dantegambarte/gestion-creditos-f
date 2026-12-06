export interface PlanillaEntry {
  clientName: string;
  clientDni: string;
  clientPhone: string | null;
  clientAddress: string | null;
  creditId: string;
  creditType: string;
  installmentNumber: number;
  amount: number;
  paidAmount: number;
  dueDate: string;
  paymentStatus: string;
  /** Frase contextual armada en backend, p.ej. "Cuota 1 de 12 · crédito de Lavarropas". */
  collectionReference: string;
  /** Otras cuotas del mismo crédito incluidas en la planilla (para "adeuda N más"). */
  additionalInstallmentsCount: number;
  /** Cliente de la cuota, para agrupar el PDF por cliente (#197). null con back viejo. */
  customerId?: string | null;
  /** Total de cuotas vencidas del cliente ("Tiene N cuotas vencidas"). null con back viejo. */
  customerOverdueInstallmentsCount?: number | null;
}

export interface GeneratedPlanillaResult {
  collectorId: string;
  collectorName: string;
  fecha: string;
  clientCount: number;
  totalAmount: number;
  sheetId: string;
  entries: PlanillaEntry[];
}
