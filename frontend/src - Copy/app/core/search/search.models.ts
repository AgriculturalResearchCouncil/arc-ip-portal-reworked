export type SearchHitKind = 'disclosure' | 'assessment' | 'patent' | 'pbr' | 'document' | 'person';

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

export interface RelationshipNode {
  key: string;
  kind: SearchHitKind | 'asset' | 'externalParty';
  id: number;
  label: string;
  parentId: number | null;
  matched: boolean;
}

export interface RelationshipGraph {
  nodes: RelationshipNode[];
  edges: Array<{ source: string; target: string; label: string }>;
  truncated: boolean;
}

export function isSearchableQuery(query: string): boolean {
  const value = query.trim();
  return value.length >= 2 || /^\d$/.test(value);
}

export function searchHitRoute(hit: SearchHit): (string | number)[] {
  switch (hit.kind) {
    case 'disclosure': return ['/disclosures', hit.id];
    case 'assessment': return ['/assessments', hit.id];
    case 'patent': return ['/patents/cases', hit.id];
    case 'document': return ['/documents', hit.id];
    case 'person': return hit.parentId ? ['/disclosures', hit.parentId] : ['/search'];
    case 'pbr': return ['/pbr'];
  }
}

export const searchKindIcons: Record<SearchHitKind, string> = {
  disclosure: 'document-text-outline', assessment: 'shield-checkmark-outline',
  patent: 'ribbon-outline', pbr: 'leaf-outline', document: 'document-outline', person: 'person-outline'
};
