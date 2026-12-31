import { Component, OnDestroy, OnInit, inject } from '@angular/core';
import { MessageService } from 'primeng/api';
import { DedupMessageService } from '../../../core/services/dedup-message.service';
import { ToastModule } from 'primeng/toast';
import { ActiveTabScrollerDirective } from '../../../shared/directives/active-tab-scroller.directive';
import { AvailableCommissionsFacade } from './available-commissions.facade';
import { CommissionsAvailableTabComponent } from './available-tab/commissions-available-tab.component';
import { CommissionEmployeesStore } from './commission-employees.store';
import { CommissionsFacade } from './commissions.facade';
import { LiquidationActionsFacade } from './liquidation-actions.facade';
import { LiquidationExportFacade } from './liquidation-export.facade';
import { CommissionsLiquidationDialogsComponent } from './liquidation-dialogs/commissions-liquidation-dialogs.component';
import { CommissionsLiquidationsTabComponent } from './liquidations-tab/commissions-liquidations-tab.component';
import { LiquidationsFacade } from './liquidations.facade';
import { CommissionsSalariesTabComponent } from './salaries-tab/commissions-salaries-tab.component';

@Component({
  selector: 'app-commissions',
  imports: [
    ToastModule,
    CommissionsAvailableTabComponent,
    CommissionsLiquidationsTabComponent,
    CommissionsSalariesTabComponent,
    CommissionsLiquidationDialogsComponent,
    ActiveTabScrollerDirective,
  ],
  providers: [
    { provide: MessageService, useClass: DedupMessageService },
    CommissionEmployeesStore,
    LiquidationActionsFacade,
    AvailableCommissionsFacade,
    LiquidationsFacade,
    CommissionsFacade,
    LiquidationExportFacade,
  ],
  templateUrl: './commissions.component.html',
})
export class CommissionsComponent implements OnInit, OnDestroy {
  readonly vm = inject(CommissionsFacade);
  readonly available = inject(AvailableCommissionsFacade);
  readonly list = inject(LiquidationsFacade);
  readonly actions = inject(LiquidationActionsFacade);
  readonly employees = inject(CommissionEmployeesStore);
  readonly exporter = inject(LiquidationExportFacade);
  readonly formatCurrency = (value: number): string => this.vm.formatCurrency(value);
  readonly formatDate = (iso: string): string => this.vm.formatDate(iso);

  /**
   * Inicializa el estado de la pantalla a través del facade.
   */
  ngOnInit(): void {
    this.vm.init();
  }

  /**
   * Libera recursos del facade al destruir el componente.
   */
  ngOnDestroy(): void {
    this.vm.destroy();
  }
}
