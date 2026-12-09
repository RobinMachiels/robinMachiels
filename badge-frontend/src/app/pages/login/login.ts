import { Component, inject, signal } from '@angular/core';
import { email, form, FormField, required, submit } from '@angular/forms/signals';
import { Router } from '@angular/router';
import { AuthService } from '../../services/auth.service';

interface LoginModel {
  email: string;
  password: string;
}

@Component({
  imports: [FormField],
  selector: 'app-login',
  styleUrl: './login.css',
  templateUrl: './login.html',
})
export class Login {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  private readonly loginModel = signal<LoginModel>({
    email: '',
    password: '',
  });

  protected readonly loginForm = form(this.loginModel, (schemaPath) => {
    required(schemaPath.email, { message: 'Email is required.' });
    email(schemaPath.email, { message: 'Enter a valid email address.' });
    required(schemaPath.password, { message: 'Password is required.' });
  });

  protected readonly submitting = signal(false);
  protected readonly errorMessage = signal<string | null>(null);

  protected async onSubmit(event: Event): Promise<void> {
    event.preventDefault();
    this.errorMessage.set(null);

    await submit(this.loginForm, async (fieldTree) => {
      const value = fieldTree().value();
      this.submitting.set(true);
      try {
        await this.auth.login(value.email.trim(), value.password);
        await this.router.navigateByUrl('/');
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unable to sign in.';
        this.errorMessage.set(message);
      } finally {
        this.submitting.set(false);
      }
    });
  }
}
