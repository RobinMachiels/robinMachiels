import { DatePipe } from '@angular/common';
import { Component, inject, OnInit, signal } from '@angular/core';
import { Badge } from '../../models/badge.model';
import { Serverroom } from '../../models/serverroom.model';
import { BadgeAccessService } from '../../services/badge-access.service';
import { BadgeService } from '../../services/badge.service';

@Component({
  imports: [DatePipe],
  selector: 'app-my-badges',
  styleUrl: './my-badges.css',
  templateUrl: './my-badges.html',
})
export class MyBadges implements OnInit {
  private readonly badgeService = inject(BadgeService);
  private readonly badgeAccessService = inject(BadgeAccessService);

  protected readonly badges = signal<Badge[]>([]);
  protected readonly loading = signal(true);
  protected readonly errorMessage = signal<string | null>(null);

  protected readonly selectedBadge = signal<Badge | null>(null);
  protected readonly serverrooms = signal<Serverroom[]>([]);
  protected readonly loadingRooms = signal(false);
  protected readonly roomsError = signal<string | null>(null);

  async ngOnInit(): Promise<void> {
    await this.loadBadges();
  }

  protected async loadBadges(): Promise<void> {
    this.loading.set(true);
    this.errorMessage.set(null);
    try {
      const list = await this.badgeService.getMyBadges();
      this.badges.set(list);
    } catch (err) {
      this.errorMessage.set(err instanceof Error ? err.message : 'Failed to load badges.');
    } finally {
      this.loading.set(false);
    }
  }

  protected async selectBadge(badge: Badge): Promise<void> {
    if (this.selectedBadge()?.id === badge.id) {
      this.selectedBadge.set(null);
      this.serverrooms.set([]);
      this.roomsError.set(null);
      return;
    }

    this.selectedBadge.set(badge);
    this.loadingRooms.set(true);
    this.roomsError.set(null);
    this.serverrooms.set([]);

    try {
      const rooms = await this.badgeAccessService.getBadgeServerrooms(badge.id);
      this.serverrooms.set(rooms);
    } catch (err) {
      this.roomsError.set(
        err instanceof Error ? err.message : 'Failed to load serverroom access.'
      );
    } finally {
      this.loadingRooms.set(false);
    }
  }

  protected isBadgeActive(badge: Badge): boolean {
    if (!badge.validUntil) {
      return true;
    }
    return Date.parse(badge.validUntil) > Date.now();
  }
}
