export type SearchHitKind = 'disclosure' | 'patent' | 'pbr' | 'document';

export interface SearchHit {
  kind: SearchHitKind;
  id: number;
  label: string;
  sublabel: string | null;
  meta: string | null;
  parentId: number | null;
}

export interface SearchResponse {
  results: SearchHit[];
}
