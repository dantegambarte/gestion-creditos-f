import { SimpleChange } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { CollectionAttemptsService } from '../collection-attempts.service';
import { VisitCoverage } from '../models/collection-attempt.model';
import {
  VisitCoverageNoticeComponent,
  buildVisitCoverageMessage,
} from './visit-coverage-notice.component';

const coverage = (overrides: Partial<VisitCoverage> = {}): VisitCoverage => ({
  visitDate: '2026-12-15',
  overdueInstallments: 0,
  upcomingInstallments: 0,
  creditsCount: 0,
  ...overrides,
});

describe('buildVisitCoverageMessage (#224)', () => {
  it('vencidas en varios créditos', () => {
    expect(buildVisitCoverageMessage(coverage({ overdueInstallments: 3, creditsCount: 2 }))).toBe(
      'El cliente tiene 3 cuotas vencidas más, en 2 créditos. ' +
        'La visita del 15/12 se aplica también a esas cuotas: ese día el cobrador lo visita por todas.',
    );
  });

  it('una vencida en un crédito', () => {
    expect(buildVisitCoverageMessage(coverage({ overdueInstallments: 1, creditsCount: 1 }))).toBe(
      'El cliente tiene 1 cuota vencida más. ' +
        'La visita del 15/12 se aplica también a esa cuota: ese día el cobrador lo visita por todas.',
    );
  });

  it('las cuotas que todavía no vencen no se mencionan', () => {
    expect(
      buildVisitCoverageMessage(
        coverage({ overdueInstallments: 2, upcomingInstallments: 1, creditsCount: 1 }),
      ),
    ).toBe(
      'El cliente tiene 2 cuotas vencidas más. ' +
        'La visita del 15/12 se aplica también a esas cuotas: ese día el cobrador lo visita por todas.',
    );
  });

  it('sin vencidas no hay aviso, aunque haya cuotas por vencer', () => {
    expect(buildVisitCoverageMessage(coverage({ upcomingInstallments: 2 }))).toBe('');
    expect(buildVisitCoverageMessage(coverage())).toBe('');
    expect(buildVisitCoverageMessage(null)).toBe('');
  });
});

describe('VisitCoverageNoticeComponent (#224)', () => {
  let fixture: ComponentFixture<VisitCoverageNoticeComponent>;
  let svc: jasmine.SpyObj<CollectionAttemptsService>;

  beforeEach(() => {
    svc = jasmine.createSpyObj('CollectionAttemptsService', ['getVisitCoverage']);
    TestBed.configureTestingModule({
      imports: [VisitCoverageNoticeComponent],
      providers: [{ provide: CollectionAttemptsService, useValue: svc }],
    });
    fixture = TestBed.createComponent(VisitCoverageNoticeComponent);
  });

  const setInputs = (installmentId: string | null, visitDate: string | null) => {
    const c = fixture.componentInstance;
    c.installmentId = installmentId;
    c.visitDate = visitDate;
    c.ngOnChanges({
      installmentId: new SimpleChange(null, installmentId, false),
      visitDate: new SimpleChange(null, visitDate, false),
    });
    fixture.detectChanges();
  };

  const notice = (): HTMLElement | null =>
    fixture.nativeElement.querySelector('[data-cy="visit-coverage-notice"]');

  it('consulta la cobertura y muestra el aviso', () => {
    svc.getVisitCoverage.and.returnValue(of(coverage({ overdueInstallments: 2, creditsCount: 2 })));
    setInputs('inst-1', '2026-12-15');

    expect(svc.getVisitCoverage).toHaveBeenCalledWith('inst-1', '2026-12-15');
    expect(notice()?.textContent).toContain('2 cuotas vencidas más, en 2 créditos');
  });

  it('sin fecha no consulta ni muestra nada', () => {
    setInputs('inst-1', '');
    expect(svc.getVisitCoverage).not.toHaveBeenCalled();
    expect(notice()).toBeNull();
  });

  it('si la consulta falla no muestra nada', () => {
    svc.getVisitCoverage.and.returnValue(throwError(() => ({ status: 500 })));
    setInputs('inst-1', '2026-12-15');
    expect(notice()).toBeNull();
  });

  it('al cambiar la fecha a una sin cobertura, el aviso desaparece', () => {
    svc.getVisitCoverage.and.returnValue(of(coverage({ overdueInstallments: 1, creditsCount: 1 })));
    setInputs('inst-1', '2026-12-15');
    expect(notice()).not.toBeNull();

    svc.getVisitCoverage.and.returnValue(of(coverage({ visitDate: '2026-12-10' })));
    setInputs('inst-1', '2026-12-10');
    expect(notice()).toBeNull();
  });
});
