import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Badgeholders } from './badgeholders';

describe('Badgeholders', () => {
  let component: Badgeholders;
  let fixture: ComponentFixture<Badgeholders>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Badgeholders],
    }).compileComponents();

    fixture = TestBed.createComponent(Badgeholders);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
