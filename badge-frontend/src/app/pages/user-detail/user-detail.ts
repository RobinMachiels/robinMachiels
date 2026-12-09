import { DatePipe } from '@angular/common';
import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { form, FormField, required, submit } from '@angular/forms/signals';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Badge } from '../../models/badge.model';
import { Serverroom } from '../../models/serverroom.model';
import { User } from '../../models/user.model';
import { AuthService } from '../../services/auth.service';
import { BadgeAccessService } from '../../services/badge-access.service';
import { BadgeService } from '../../services/badge.service';
import { ServerroomService } from '../../services/serverroom.service';
import { UserService } from '../../services/user.service';

interface CreateBadgeModel {
  firstName: string;
  lastname: string;
  validUntil: string;
}

@Component({
  imports: [DatePipe, FormField, RouterLink],
  selector: 'app-user-detail',
  styleUrl: './user-detail.css',
  templateUrl: './user-detail.html',
})
export class UserDetail implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly auth = inject(AuthService);
  private readonly userService = inject(UserService);
  private readonly badgeService = inject(BadgeService);
  private readonly serverroomService = inject(ServerroomService);
  private readonly badgeAccessService = inject(BadgeAccessService);

  protected readonly targetUser = signal<User | null>(null);
  protected readonly badges = signal<Badge[]>([]);
  protected readonly companyServerrooms = signal<Serverroom[]>([]);
  protected readonly loading = signal(true);
  protected readonly errorMessage = signal<string | null>(null);
  protected readonly successMessage = signal<string | null>(null);
  protected readonly submittingBadge = signal(false);
  protected readonly busyBadgeId = signal<number | null>(null);
  protected readonly reactivatingBadgeId = signal<number | null>(null);
  protected readonly reactivateValidUntil = signal('');

  protected readonly selectedBadge = signal<Badge | null>(null);
  protected readonly assignedServerrooms = signal<Serverroom[]>([]);
  protected readonly loadingRooms = signal(false);
  protected readonly busyRoomId = signal<number | null>(null);

  protected readonly assignedRoomIds = computed(
    () => new Set(this.assignedServerrooms().map((room) => room.id))
  );

  private readonly createBadgeModel = signal<CreateBadgeModel>({
    firstName: '',
    lastname: '',
    validUntil: '',
  });

  protected readonly createBadgeForm = form(this.createBadgeModel, (schemaPath) => {
    required(schemaPath.firstName, { message: 'First name is required.' });
    required(schemaPath.lastname, { message: 'Last name is required.' });
  });

  async ngOnInit(): Promise<void> {
    await this.loadData();
  }

  protected async loadData(): Promise<void> {
    const idParam = this.route.snapshot.paramMap.get('id');
    const userId = Number(idParam);
    if (!idParam || Number.isNaN(userId)) {
      this.errorMessage.set('Invalid user ID.');
      this.loading.set(false);
      return;
    }

    this.loading.set(true);
    this.errorMessage.set(null);
    try {
      const users = await this.userService.getUsers();
      const foundUser = users.find((u) => u.id === userId) ?? null;
      if (!foundUser) {
        this.targetUser.set(null);
        this.errorMessage.set('User not found.');
        return;
      }

      this.targetUser.set(foundUser);
      const companyId = foundUser.company_id ?? this.auth.user()?.company_id ?? null;
      if (companyId) {
        const [companyBadges, rooms] = await Promise.all([
          this.badgeService.getCompanyBadges(companyId),
          this.serverroomService.getCompanyServerrooms(companyId),
        ]);
        this.badges.set(companyBadges.filter((b) => b.user_id === userId));
        this.companyServerrooms.set(rooms);
      } else {
        this.badges.set([]);
        this.companyServerrooms.set([]);
      }
    } catch (err) {
      this.errorMessage.set(err instanceof Error ? err.message : 'Failed to load user details.');
    } finally {
      this.loading.set(false);
    }
  }

  protected isBadgeActive(badge: Badge): boolean {
    if (!badge.validUntil) {
      return true;
    }
    return Date.parse(badge.validUntil) > Date.now();
  }

  protected async onCreateBadge(event: Event): Promise<void> {
    event.preventDefault();
    const user = this.targetUser();
    if (!user) {
      return;
    }

    this.errorMessage.set(null);
    this.successMessage.set(null);

    await submit(this.createBadgeForm, async (fieldTree) => {
      const value = fieldTree().value();
      const companyId = user.company_id ?? this.auth.user()?.company_id ?? null;
      const formattedValidUntil = this.formatValidUntil(value.validUntil);

      this.submittingBadge.set(true);
      try {
        await this.badgeService.createBadge({
          firstName: value.firstName.trim(),
          lastname: value.lastname.trim(),
          validUntil: formattedValidUntil,
          company_id: companyId,
          user_id: user.id,
        });

        this.createBadgeModel.set({ firstName: '', lastname: '', validUntil: '' });
        await this.refreshBadges(user.id, companyId);
        this.successMessage.set('Badge created.');
      } catch (err) {
        this.errorMessage.set(err instanceof Error ? err.message : 'Failed to create badge.');
      } finally {
        this.submittingBadge.set(false);
      }
    });
  }

  protected startReactivate(badge: Badge): void {
    this.reactivatingBadgeId.set(badge.id);
    this.reactivateValidUntil.set('');
    this.errorMessage.set(null);
    this.successMessage.set(null);
  }

  protected cancelReactivate(): void {
    this.reactivatingBadgeId.set(null);
    this.reactivateValidUntil.set('');
  }

  protected onReactivateDateInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.reactivateValidUntil.set(input.value);
  }

  protected async onToggleBadgeStatus(
    badge: Badge,
    activate: boolean,
    validUntilInput = ''
  ): Promise<void> {
    this.busyBadgeId.set(badge.id);
    this.errorMessage.set(null);
    this.successMessage.set(null);

    try {
      await this.badgeService.updateBadgeStatus(badge.id, {
        active: activate,
        validUntil: activate ? this.formatValidUntil(validUntilInput) : null,
      });
      if (activate) {
        this.cancelReactivate();
      }
      const user = this.targetUser();
      if (user) {
        await this.refreshBadges(user.id, user.company_id ?? this.auth.user()?.company_id ?? null);
      }
      this.successMessage.set(activate ? 'Badge activated.' : 'Badge revoked.');
    } catch (err) {
      this.errorMessage.set(
        err instanceof Error ? err.message : 'Failed to update badge status.'
      );
    } finally {
      this.busyBadgeId.set(null);
    }
  }

  protected async onDeleteBadge(badge: Badge): Promise<void> {
    this.busyBadgeId.set(badge.id);
    this.errorMessage.set(null);
    this.successMessage.set(null);

    try {
      await this.badgeService.deleteBadge(badge.id);
      if (this.selectedBadge()?.id === badge.id) {
        this.selectedBadge.set(null);
        this.assignedServerrooms.set([]);
      }
      const user = this.targetUser();
      if (user) {
        await this.refreshBadges(user.id, user.company_id ?? this.auth.user()?.company_id ?? null);
      }
      this.successMessage.set(`Badge #${badge.id} deleted.`);
    } catch (err) {
      this.errorMessage.set(err instanceof Error ? err.message : 'Failed to delete badge.');
    } finally {
      this.busyBadgeId.set(null);
    }
  }

  protected async selectBadge(badge: Badge): Promise<void> {
    if (this.selectedBadge()?.id === badge.id) {
      this.selectedBadge.set(null);
      this.assignedServerrooms.set([]);
      return;
    }

    this.selectedBadge.set(badge);
    await this.loadAssignedServerrooms(badge.id);
  }

  protected async onToggleRoomAccess(room: Serverroom, grant: boolean): Promise<void> {
    const badge = this.selectedBadge();
    if (!badge) {
      return;
    }

    this.busyRoomId.set(room.id);
    this.errorMessage.set(null);
    this.successMessage.set(null);

    try {
      if (grant) {
        await this.badgeAccessService.grantAccess({
          badge_id: badge.id,
          serverroom_id: room.id,
        });
      } else {
        await this.badgeAccessService.revokeAccess({
          badge_id: badge.id,
          serverroom_id: room.id,
        });
      }
      await this.loadAssignedServerrooms(badge.id);
      this.successMessage.set(
        grant
          ? `Granted access to Serverroom ${room.label}.`
          : `Removed access to Serverroom ${room.label}.`
      );
    } catch (err) {
      this.errorMessage.set(
        err instanceof Error ? err.message : 'Failed to update serverroom access.'
      );
    } finally {
      this.busyRoomId.set(null);
    }
  }

  private formatValidUntil(value: string): string | null {
    return value ? `${value.replace('T', ' ')}:00` : null;
  }

  private async refreshBadges(userId: number, companyId: number | null): Promise<void> {
    if (!companyId) {
      return;
    }
    const companyBadges = await this.badgeService.getCompanyBadges(companyId);
    const userBadges = companyBadges.filter((b) => b.user_id === userId);
    this.badges.set(userBadges);

    const currentSelected = this.selectedBadge();
    if (currentSelected) {
      const updated = userBadges.find((b) => b.id === currentSelected.id) ?? null;
      this.selectedBadge.set(updated);
    }
  }

  private async loadAssignedServerrooms(badgeId: number): Promise<void> {
    this.loadingRooms.set(true);
    try {
      const rooms = await this.badgeAccessService.getBadgeServerrooms(badgeId);
      this.assignedServerrooms.set(rooms);
    } catch (err) {
      this.errorMessage.set(
        err instanceof Error ? err.message : 'Failed to load serverroom access.'
      );
    } finally {
      this.loadingRooms.set(false);
    }
  }
}
