import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../../environments/environment';
import { jwtInterceptor } from '../../core/interceptors/jwt.interceptor';
import { CollectionAttemptsService } from './collection-attempts.service';
import { VisitCoverage } from './models/collection-attempt.model';

const BASE = environment.apiBaseUrl;

describe('CollectionAttemptsService', () => {
  let service: CollectionAttemptsService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        CollectionAttemptsService,
        provideHttpClient(withInterceptors([jwtInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    service = TestBed.inject(CollectionAttemptsService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
    localStorage.removeItem(environment.tokenKey);
  });

  describe('getVisitCoverage (#224)', () => {
    it('manda installment_id y date como query params y mapea a camelCase', () => {
      let result: VisitCoverage | undefined;
      service.getVisitCoverage('inst-1', '2026-12-15').subscribe((r) => (result = r));

      const req = httpMock.expectOne((r) => r.url === `${BASE}/collection-attempts/visit-coverage`);
      expect(req.request.method).toBe('GET');
      expect(req.request.params.get('installment_id')).toBe('inst-1');
      expect(req.request.params.get('date')).toBe('2026-12-15');
      req.flush({
        ok: true,
        message: '',
        data: { visit_date: '2026-12-15', overdue_installments: 3, credits_count: 2 },
      });

      expect(result).toEqual({ visitDate: '2026-12-15', overdueInstallments: 3, creditsCount: 2 });
    });
  });
});
