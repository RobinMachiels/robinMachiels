import { Service } from '@angular/core';
import { CreateUserRequest, User } from '../models/user.model';
import { apiFetch } from './api.utils';

/**
 * Service for interacting with the users table endpoints.
 */
@Service()
export class UserService {
  getUsers(): Promise<User[]> {
    return apiFetch<User[]>('/users');
  }

  createUser(payload: CreateUserRequest): Promise<User> {
    return apiFetch<User>('/users', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  deleteUser(id: number): Promise<void> {
    return apiFetch<void>(`/users/${id}`, {
      method: 'DELETE',
    });
  }
}
