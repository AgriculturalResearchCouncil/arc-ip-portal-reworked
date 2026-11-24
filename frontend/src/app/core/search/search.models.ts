// ---------------------------------------------------------------------------
// Search models.
//
// 'patent_specification' is a new hit kind that the backend now returns from
// /search for specification versions. It routes to the parent patent case
// because the version detail is shown inside that case page.
// ---------------------------------------------------------------------------

export type SearchHitKind =
  | 'disclosure'
  | 'assessment'
  | 'patent'
  | 'pbr'
  | 'document'
  | 'person'
  | 'patent_specification';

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
    // Specification versions do not have their own page. They live inside the
    // parent patent case, so navigate there using parentId (the case id), with
    // hit.id as a safe fallback in case the backend ever omits parentId.
    case 'patent_specification': return ['/patents/cases', hit.parentId ?? hit.id];
  }
}

export const searchKindIcons: Record<SearchHitKind, string> = {
  disclosure: 'document-text-outline',
  assessment: 'shield-checkmark-outline',
  patent: 'ribbon-outline',
  pbr: 'leaf-outline',
  document: 'document-outline',
  person: 'person-outline',
  // Reuse the patent icon for specification versions. If you want a distinct
  // glyph, use 'document-text-outline' or 'layers-outline' here, provided the
  // icon is registered with addIcons() in app-shell.component.ts.
  patent_specification: 'ribbon-outline'
};