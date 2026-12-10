import { SimpleChange } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Subject, of, throwError } from 'rxjs';
import { CollectionAttemptsService } from '../collection-attempts.service';
import { VisitCoverage } from '../models/collection-attempt.model';
import {
  VisitCoverageNoticeComponent,
  buildVisitCoverageMessage,
} from './visit-coverage-notice.component';

const coverage = (overrides: Partial<VisitCoverage> = {}): VisitCoverage => ({
  visitDate: '2026-12-15',
  overdueInstallments: 0,
  creditsCount: 0,
  ...overrides,
});

describe('buildVisitCoverageMessage (#224)', () => {
  it('vencidas en varios créditos', () => {
    expect(
      buildVisitCoverageMessage(
        coverage({ overdueInstallments: 3, creditsCount: 2 }),
        '2026-12-15',
      ),
    ).toBe(
      'El cliente tiene 3 cuotas vencidas más, en 2 créditos. ' +
        'La visita del 15/12 se aplica también a esas cuotas: ese día el cobrador lo visita por todas.',
    );
  });

  it('una sola vencida: sin "por todas"', () => {
    expect(
      buildVisitCoverageMessage(
        coverage({ overdueInstallments: 1, creditsCount: 1 }),
        '2026-12-15',
      ),
    ).toBe(
      'El cliente tiene 1 cuota vencida más. La visita del 15/12 se aplica también a esa cuota.',
    );
  });

  it('la fecha sale del input, no de la respuesta del back', () => {
    expect(
      buildVisitCoverageMessage(
        coverage({ visitDate: '2026-12-15T00:00:00Z', overdueInstallments: 2, creditsCount: 1 }),
        '2026-12-15',
      ),
    ).toContain('La visita del 15/12 se aplica');
  });

  it('sin vencidas no hay aviso (las cuotas por vencer no se mencionan)', () => {
    expect(buildVisitCoverageMessage(coverage(), '2026-12-15')).toBe('');
    expect(buildVisitCoverageMessage(null, '2026-12-15')).toBe('');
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

  it('sin cuota no consulta ni muestra nada', () => {
    setInputs(null, '2026-12-15');
    expect(svc.getVisitCoverage).not.toHaveBeenCalled();
    expect(notice()).toBeNull();
  });

  it('con la fecha mal formada no consulta ni muestra nada', () => {
    setInputs('inst-1', '2026-1-5');
    setInputs('inst-1', '15/12/2026');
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

  it('descarta la respuesta de una fecha anterior si llega después del cambio', () => {
    const forA = new Subject<VisitCoverage>();
    const forB = new Subject<VisitCoverage>();
    svc.getVisitCoverage.and.callFake((_id: string, date: string) =>
      date === '2026-12-15' ? forA : forB,
    );

    setInputs('inst-1', '2026-12-15');
    setInputs('inst-1', '2026-12-20');
    forA.next(coverage({ overdueInstallments: 5, creditsCount: 3 }));
    fixture.detectChanges();
    expect(notice()).toBeNull();

    forB.next(coverage({ visitDate: '2026-12-20', overdueInstallments: 2, creditsCount: 1 }));
    fixture.detectChanges();
    expect(notice()?.textContent).toContain('2 cuotas vencidas más');
    expect(notice()?.textContent).toContain('20/12');
  });
});
