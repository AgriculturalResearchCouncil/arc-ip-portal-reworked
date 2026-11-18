import { Injectable, inject } from '@angular/core';
import { ApiService } from '../api/api.service';

export interface Country {
  id: number;
  name: string;
  isoCode: string;
  region?: string | null;
}

@Injectable({ providedIn: 'root' })
export class CountryService {
  private readonly api = inject(ApiService);
  list() { return this.api.get<Country[]>('/countries'); }
}
