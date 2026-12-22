import {
  ChangeDetectionStrategy,
  Component,
  effect,
  input,
  signal,
  untracked,
} from '@angular/core';
import { NgIf } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { API_RESPONSES, ApiEndpoint } from './api-client.data';

@Component({
  selector: 'app-playground-api-client',
  imports: [NgIf, FormsModule],
  templateUrl: './api-client.html',
  styleUrl: './api-client.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ApiClient {
  /** The tab stays mounted while hidden so the selected endpoint survives tab switches. */
  readonly active = input(false);

  protected readonly apiEndpoint = signal<string>('/api/v1/profile');
  protected readonly apiLoading = signal<boolean>(false);
  protected readonly apiResponse = signal<string>('');

  constructor() {
    // Populate the initial response
    this.updateApiResponse();

    // Refresh the response each time the tab is opened
    effect(() => {
      if (this.active()) {
        untracked(() => this.updateApiResponse());
      }
    });
  }

  protected updateApiResponse(): void {
    const resObj = API_RESPONSES[this.apiEndpoint() as ApiEndpoint] ?? {};
    this.apiResponse.set(JSON.stringify(resObj, null, 2));
  }

  protected triggerApiRequest(): void {
    this.apiLoading.set(true);
    setTimeout(() => {
      this.updateApiResponse();
      this.apiLoading.set(false);
    }, 600);
  }
}
