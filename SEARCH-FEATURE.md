# IP Asset Register - Search Feature Documentation

## Overview

The IP Asset Register search feature enables users to discover IP assets from both the legacy system and the portal's native IP disclosure workflow. The enhanced search now queries across **9 searchable fields** to provide comprehensive asset discovery.

## Searchable Fields

The search functionality includes the following fields with substring matching (case-insensitive):

| Field | Source | Description |
|-------|--------|-------------|
| **Title** | Both | The primary IP asset name or title |
| **Description** | Both | Detailed description of the asset |
| **Record Type** | Both | Asset classification (PBR, Patent, Trademark, Design, Copyright, etc) |
| **Status** | Both | Current asset status (Filed, Granted, Active, etc) |
| **Asset Number** | Both | Official registration or filing number |
| **Institution Name** | Both | Campus/Institute associated with the asset |
| **Disclosure Title** | Native only | Title of the IP disclosure workflow (native assets) |
| **Protection Mechanism** | Both | Type of IP protection (Patent, Copyright, etc) |
| **Jurisdiction** | Both | Country/region where protection is registered |

## Search Behavior

### How Search Works

1. **Partial Matching**: Search terms match any part of the field content
   - Searching for "rice" will find "Rice breeding program", "rice genetics", etc.
   - Case-insensitive: "Rice", "RICE", "rice" all produce same results

2. **Multiple Fields**: A single search query checks all 9 fields simultaneously
   - If any field matches, the asset is included in results
   - No need to specify which field to search

3. **Wildcard Escaping**: Special characters in search terms are safely escaped
   - Backslash `\`, percent `%`, and bracket `[` are treated as literal characters
   - Prevents SQL injection and unintended pattern matching

### Combining Filters

Search supports combining text search with structured filters:

```
Search Text + Source Filter + Type Filter + Status Filter = Results
```

**Example searches:**
- Text: "wheat", Source: "Legacy" → Find all legacy wheat-related assets
- Text: "breeding", Type: "PBR", Status: "Active" → Find active PBR breeding programs
- Text: "", Source: "Portal", Type: "Patent" → All native portal patents
- Text: "maize", Source: "All" → All maize assets (both legacy and native)

## Frontend Implementation

### Component: `LegacyAssetsComponent`

**Location**: `frontend/src/app/pages/legacy-assets.component.ts`

#### Search Form Fields

```html
<form (ngSubmit)="search()" class="search-form">
  <!-- Text search -->
  <ion-input label="Search title, type or status" 
    [(ngModel)]="searchText" name="search" [maxlength]="100">
  </ion-input>
  
  <!-- Source filter -->
  <ion-select label="Source" [(ngModel)]="sourceFilter" name="source">
    <ion-select-option value="ALL">All sources</ion-select-option>
    <ion-select-option value="LEGACY">Legacy assets</ion-select-option>
    <ion-select-option value="NATIVE">Portal assets</ion-select-option>
  </ion-select>
  
  <!-- Type filter -->
  <ion-select label="Type" [(ngModel)]="typeFilter" name="recordType">
    <ion-select-option value="">All types</ion-select-option>
    <ion-select-option value="PBR">PBR</ion-select-option>
    <ion-select-option value="PATENT">Patent</ion-select-option>
    <ion-select-option value="TRADEMARK">Trademark</ion-select-option>
    <!-- ... more types ... -->
  </ion-select>
  
  <!-- Status filter -->
  <ion-input label="Status" [(ngModel)]="statusFilter" name="status" 
    [maxlength]="30">
  </ion-input>
  
  <!-- Action buttons -->
  <ion-button type="submit" [disabled]="loading">Search</ion-button>
  <ion-button type="button" fill="outline" (click)="clearSearch()">Clear</ion-button>
</form>
```

#### Component Properties

```typescript
searchText = '';           // User's text search input
sourceFilter: 'ALL' | 'LEGACY' | 'NATIVE' = 'ALL';  // Source selection
typeFilter = '';           // Record type filter (empty = all)
statusFilter = '';         // Status filter (empty = all)
appliedSearch = '';        // Currently applied search term
appliedSource = 'ALL';     // Currently applied source
appliedType = '';          // Currently applied type
appliedStatus = '';        // Currently applied status
```

#### Methods

**`search(): void`**
- Captures current form values into "applied" variables
- Resets pagination to page 1
- Calls `load(1)` to fetch results

**`clearSearch(): void`**
- Resets all search fields to default
- Calls `search()` to fetch all assets

**`load(page: number): void`**
- Fetches assets from backend API: `GET /api/asset-register`
- Query parameters:
  - `page`: Page number (1-indexed)
  - `pageSize`: Items per page (fixed at 50)
  - `search`: Search text
  - `source`: Source filter (ALL, LEGACY, NATIVE)
  - `recordType`: Type filter
  - `status`: Status filter
- Handles loading state and error messages
- Supports pagination with Previous/Next navigation

**`open(id: string): void`**
- Fetches detailed asset info: `GET /api/asset-register/:id`
- Expands row to show full asset details
- Returns detailed fields (created date, assignment status, etc)

**`closeDetails(): void`**
- Hides the expanded detail row
- Clears detail view data

## Backend Implementation

### Route: `GET /api/asset-register`

**Location**: `backend/src/routes/legacyAssets.js`

#### Query Parameters

| Parameter | Type | Default | Max Length | Notes |
|-----------|------|---------|------------|-------|
| `page` | number | 1 | 21,474,836 | 1-indexed page number |
| `pageSize` | number | 50 | 100 | Results per page |
| `search` | string | "" | 100 | Text search across all fields |
| `source` | enum | "ALL" | - | ALL \| LEGACY \| NATIVE |
| `recordType` | string | "" | 30 | Filter by asset type |
| `status` | string | "" | 30 | Filter by status |

#### Response Format

```json
{
  "items": [
    {
      "recordId": "legacy:a1b2c3d4-e5f6-4a5b-9c8d-7e6f5a4b3c2d",
      "source": "LEGACY",
      "sourceRecordId": "a1b2c3d4-e5f6-4a5b-9c8d-7e6f5a4b3c2d",
      "recordType": "PBR",
      "title": "Rice breeding program 2020",
      "status": "Active",
      "assetNumber": "REG2020/001",
      "filedAt": "2020-03-15T00:00:00.000Z",
      "grantedAt": "2020-06-20T00:00:00.000Z",
      "expiryDate": "2025-06-20T00:00:00.000Z",
      "instituteId": "arc-institute-001",
      "ownerId": "user-id-123",
      "createdAt": "2020-01-01T10:30:00.000Z",
      "updatedAt": "2024-11-22T18:27:00.000Z"
    }
  ],
  "page": 1,
  "pageSize": 50,
  "total": 234,
  "hasMore": true
}
```

#### SQL Query

The backend uses a SQL Server query with:

1. **CTE (Common Table Expression) - `unified`**
   - Combines legacy and native asset sources
   - Selects common fields from both tables
   - Joins enrichment data for legacy assets

2. **Legacy Assets Subset**
   - Source: `dbo.legacy_ip_assets`
   - Enrichment: `dbo.legacy_asset_enrichment`
   - Prefix: "legacy:" + UUID

3. **Native Assets Subset**
   - Source: `dbo.asset_register`
   - Disclosure info: `dbo.disclosures`
   - Protection mechanism: `dbo.ProtectionMechanisms`
   - Jurisdiction: `dbo.Jurisdictions`
   - Assessment data: `dbo.assessments`
   - Prefix: "native:" + ID number

#### Search Clause

```sql
WHERE (@pattern IS NULL OR 
       title LIKE @pattern ESCAPE '\\' OR 
       description LIKE @pattern ESCAPE '\\' OR 
       recordType LIKE @pattern ESCAPE '\\' OR 
       status LIKE @pattern ESCAPE '\\' OR 
       COALESCE(assetNumber,'') LIKE @pattern ESCAPE '\\' OR
       COALESCE(instituteName,'') LIKE @pattern ESCAPE '\\' OR
       COALESCE(disclosureTitle,'') LIKE @pattern ESCAPE '\\' OR
       COALESCE(protectionMechanismName,'') LIKE @pattern ESCAPE '\\' OR
       COALESCE(jurisdictionName,'') LIKE @pattern ESCAPE '\\')
AND (@typeFilter IS NULL OR recordType=@typeFilter)
AND (@statusFilter IS NULL OR status=@statusFilter)
```

**Key Points:**
- Pattern matching: `LIKE @pattern ESCAPE '\\'` with `COALESCE` for nullable fields
- Null safety: `COALESCE(..., '')` prevents NULL comparison issues
- Escaping: User input automatically escaped to prevent pattern injection
- Multiple conditions: All 9 fields checked; asset included if ANY match
- Exact filters: Type and status are exact matches (no LIKE)

#### Route Details

**Authentication**: Required (needs MANAGER_IP, SENIOR_MANAGER, or ADMIN role)

**Cache**: Disabled
```javascript
res.set("Cache-Control", "no-store");
```

**Pagination**: Offset/Fetch query pattern
```sql
ORDER BY title,recordId 
OFFSET @offset ROWS 
FETCH NEXT @pageSize ROWS ONLY
```

### Route: `GET /api/asset-register/:id`

**Location**: `backend/src/routes/legacyAssets.js`

#### Request

- **Parameter**: `id` (string)
  - Legacy format: `legacy:a1b2c3d4-e5f6-4a5b-9c8d-7e6f5a4b3c2d` (UUID)
  - Native format: `native:123` (integer ID)

#### Response Format

```json
{
  "asset": {
    "recordId": "legacy:a1b2c3d4-e5f6-4a5b-9c8d-7e6f5a4b3c2d",
    "source": "LEGACY",
    "sourceRecordId": "a1b2c3d4-e5f6-4a5b-9c8d-7e6f5a4b3c2d",
    "recordType": "PBR",
    "title": "Rice breeding program 2020",
    "description": "Detailed breeding program notes...",
    "status": "Active",
    "assetNumber": "REG2020/001",
    "filedAt": "2020-03-15T00:00:00.000Z",
    "grantedAt": "2020-06-20T00:00:00.000Z",
    "expiryDate": "2025-06-20T00:00:00.000Z",
    "instituteName": "Research Institute A",
    "disclosureTitle": "IP Disclosure #2020-001",
    "protectionMechanismName": "Plant Breeders' Right",
    "jurisdictionName": "South Africa",
    "confidentialityLevel": "Public",
    "migrationSource": "Legacy system",
    "createdAt": "2020-01-01T10:30:00.000Z",
    "updatedAt": "2024-11-22T18:27:00.000Z",
    "assessmentStatus": "APPROVED",
    "assignmentStatus": null,
    "commercialisationStatus": null
  }
}
```

#### Error Responses

**404 Not Found**
```json
{
  "error": "IP asset not found",
  "code": "not_found"
}
```

**400 Bad Request** (invalid ID format)
```json
{
  "error": "Invalid unified asset record ID",
  "code": "validation_error"
}
```

## Usage Examples

### Example 1: Search for Wheat Assets

**Frontend Request**:
```javascript
// User enters "wheat" in search box and clicks Search
this.api.get('/asset-register', {
  page: 1,
  pageSize: 50,
  search: 'wheat',
  source: 'ALL',
  recordType: '',
  status: ''
})
```

**Backend Query Execution**:
1. Convert "wheat" to pattern: `%wheat%`
2. Build WHERE clause checking all 9 fields
3. Count matching records
4. Fetch page 1 (50 results)
5. Return with total count and hasMore flag

**Results**: Returns all assets with "wheat" in title, description, type, status, etc.

### Example 2: Filter by Source and Type

**Frontend Request**:
```javascript
this.api.get('/asset-register', {
  page: 2,
  pageSize: 50,
  search: '',           // No text search
  source: 'NATIVE',     // Portal assets only
  recordType: 'PATENT', // Patents only
  status: ''
})
```

**Backend Behavior**:
1. Pattern is NULL (no search text) → Skip pattern matching
2. Source filter: Only include NATIVE assets
3. Type filter: Only assets with recordType = 'PATENT'
4. No status filter: Include all statuses
5. Return page 2 of matching results

### Example 3: View Asset Details

**Frontend Request**:
```javascript
// User clicks "View" button on an asset row
this.api.get('/asset-register/legacy:a1b2c3d4-e5f6-4a5b-9c8d-7e6f5a4b3c2d')
```

**Backend Behavior**:
1. Parse ID format: "legacy:" prefix → Legacy asset query
2. Extract UUID: `a1b2c3d4-e5f6-4a5b-9c8d-7e6f5a4b3c2d`
3. Query `legacy_ip_assets` + `legacy_asset_enrichment` JOIN
4. Return full asset record with all details
5. Display in expanded table row

## Performance Considerations

### Query Optimization

1. **CTE Efficiency**: UNION ALL is more efficient than UNION (no distinct)
2. **Indexing**: Should have indexes on:
   - `dbo.legacy_ip_assets.ip_record_id` (Primary Key)
   - `dbo.legacy_ip_assets.title`
   - `dbo.legacy_ip_assets.record_type`
   - `dbo.asset_register.id` (Primary Key)
   - `dbo.asset_register.assetType`
   - `dbo.asset_register.assetName`

3. **Filter Order**: Type and status filters applied before pattern matching
   - Reduces dataset before expensive LIKE operations
   - Pattern matching only on filtered subset

### Pagination

- Page size fixed at 50 results
- Maximum page number: 21,474,836 (limits potential issues)
- `hasMore` flag simplifies frontend pagination logic

## Common Issues & Troubleshooting

### No Results Found

**Possible Causes**:
1. Search term too specific or uses exact text
2. Asset might be in "NATIVE" but filtering on "LEGACY"
3. Type filter set to wrong value

**Solution**:
- Try partial search (e.g., "rice" instead of "rice breeding")
- Check source filter is set to "All sources"
- Verify type filter matches asset

### Search Slow with Large Datasets

**Cause**: LIKE pattern matching across multiple fields

**Solution**:
1. Add database indexes on searchable columns
2. Consider reducing page size (currently 50)
3. Use type/status filters to narrow results first

### Special Characters Not Matching

**Cause**: Backslash, percent, bracket require escaping

**Solution**:
- Backend automatically escapes special characters
- User can search naturally; escaping handled by API

## Future Enhancements

Potential improvements to search functionality:

1. **Full-Text Search (FTS)**
   - Better relevance ranking
   - Stemming and synonym support
   - Faster than LIKE on large datasets

2. **Advanced Search**
   - Search specific fields only
   - Date range filters
   - Numeric range filters

3. **Search Suggestions**
   - Auto-complete on common terms
   - Recent searches

4. **Search Analytics**
   - Track popular search terms
   - Identify missing/miscategorized assets

5. **Export Results**
   - CSV export of search results
   - Report generation

## References

- Component: [frontend/src/app/pages/legacy-assets.component.ts](./frontend/src/app/pages/legacy-assets.component.ts)
- Backend Route: [backend/src/routes/legacyAssets.js](./backend/src/routes/legacyAssets.js)
- API Service: `frontend/src/app/core/api/api.service.ts`
- Database Schema: `backend/src/db/schema/` (Tables: legacy_ip_assets, asset_register, etc)
