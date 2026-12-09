import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';

import { PlayerService } from './player.service';

describe('PlayerService score history (practice toggle)', () => {
  let service: PlayerService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HttpClientTestingModule] });
    service = TestBed.inject(PlayerService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('hides practice games by default', () => {
    service.getScoreHistory(7).subscribe();
    const req = http.expectOne(r => r.url.endsWith('webapi/players/7/score-history'));
    expect(req.request.params.get('includePractice')).toBe('false');
    req.flush({});
  });

  it('asks for practice games when the toggle is on', () => {
    service.getScoreHistory(7, true).subscribe();
    const req = http.expectOne(r => r.url.endsWith('webapi/players/7/score-history'));
    expect(req.request.params.get('includePractice')).toBe('true');
    req.flush({});
  });
});
