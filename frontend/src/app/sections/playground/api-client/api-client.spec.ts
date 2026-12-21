import { TestBed } from '@angular/core/testing';
import { ApiClient } from './api-client';
import { API_RESPONSES } from './api-client.data';

describe('ApiClient', () => {
  it('should show the profile response by default', () => {
    const client = TestBed.createComponent(ApiClient).componentInstance;

    expect(JSON.parse(client['apiResponse']())).toEqual(API_RESPONSES['/api/v1/profile']);
  });

  it('should show the response for the selected endpoint', () => {
    const client = TestBed.createComponent(ApiClient).componentInstance;

    client['apiEndpoint'].set('/api/v1/skills');
    client['updateApiResponse']();

    expect(JSON.parse(client['apiResponse']())).toEqual(API_RESPONSES['/api/v1/skills']);
  });

  it('should give the endpoint select an accessible name', async () => {
    const fixture = TestBed.createComponent(ApiClient);
    fixture.componentRef.setInput('active', true);
    await fixture.whenStable();

    const select = (fixture.nativeElement as HTMLElement).querySelector('select');

    expect(select?.getAttribute('aria-label')).toBe('API endpoint');
  });
});
