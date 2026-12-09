import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Datacenters } from './datacenters';

describe('Datacenters', () => {
  let component: Datacenters;
  let fixture: ComponentFixture<Datacenters>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Datacenters],
    }).compileComponents();

    fixture = TestBed.createComponent(Datacenters);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
