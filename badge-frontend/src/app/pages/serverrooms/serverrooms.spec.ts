import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Serverrooms } from './serverrooms';

describe('Serverrooms', () => {
  let component: Serverrooms;
  let fixture: ComponentFixture<Serverrooms>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Serverrooms],
    }).compileComponents();

    fixture = TestBed.createComponent(Serverrooms);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
