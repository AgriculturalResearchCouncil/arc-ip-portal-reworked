# IP Asset Register Search - Quick Reference

## 🔍 Search Features

### Searchable Fields
1. **Title** - Asset name
2. **Description** - Detailed notes
3. **Record Type** - PBR, Patent, Trademark, etc
4. **Status** - Filed, Active, Granted, etc
5. **Asset Number** - Official registration #
6. **Institution Name** - Campus/Institute
7. **Disclosure Title** - IP workflow title
8. **Protection Mechanism** - Type of IP protection
9. **Jurisdiction** - Country/region

### Filters Available
- **Source**: All / Legacy / Portal
- **Type**: All / PBR / Patent / Trademark / Design / Copyright / Trade Secret / Licence / Other
- **Status**: Free text filter

### Search Behavior
- ✅ Case-insensitive
- ✅ Partial word matching
- ✅ Multiple fields simultaneously
- ✅ SQL injection safe
- ✅ Paginated (50 items per page)

## 📱 Using the Search

### Basic Search
```
1. Enter search term (e.g., "wheat")
2. Click Search
3. View results
4. Use Previous/Next to navigate pages
```

### Filtered Search
```
1. Enter search text (optional)
2. Select Source (All sources / Legacy / Portal)
3. Select Type (All types / specific type)
4. Enter Status (optional)
5. Click Search
```

### View Details
```
1. Find asset in results
2. Click "View" button
3. Expanded row shows all asset details
4. Click "Close details" to hide
```

## 🔗 API Endpoints

### Search/List
```bash
GET /api/asset-register?page=1&pageSize=50&search=rice&source=ALL&recordType=&status=
```

### Get Detail
```bash
GET /api/asset-register/legacy:a1b2c3d4-e5f6-4a5b-9c8d-7e6f5a4b3c2d
GET /api/asset-register/native:123
```

## ⚙️ Backend Technical Details

### SQL Search Clause
```sql
WHERE (@pattern IS NULL OR 
       title LIKE @pattern ESCAPE '\\' OR 
       description LIKE @pattern ESCAPE '\\' OR 
       recordType LIKE @pattern ESCAPE '\\' OR 
       status LIKE @pattern ESCAPE '\\' OR 
       assetNumber LIKE @pattern ESCAPE '\\' OR
       instituteName LIKE @pattern ESCAPE '\\' OR
       disclosureTitle LIKE @pattern ESCAPE '\\' OR
       protectionMechanismName LIKE @pattern ESCAPE '\\' OR
       jurisdictionName LIKE @pattern ESCAPE '\\')
```

### Response Example
```json
{
  "items": [
    {
      "recordId": "legacy:a1b2c3d4-e5f6-4a5b-9c8d-7e6f5a4b3c2d",
      "source": "LEGACY",
      "recordType": "PBR",
      "title": "Rice breeding program 2020",
      "status": "Active",
      "assetNumber": "REG2020/001",
      "createdAt": "2020-01-01T10:30:00Z",
      "updatedAt": "2024-11-22T18:27:00Z"
    }
  ],
  "page": 1,
  "pageSize": 50,
  "total": 234,
  "hasMore": true
}
```

## 🧪 Testing

Run search tests:
```bash
cd backend
npm test -- asset-register-search
```

Tests verify:
- ✅ Pattern escaping
- ✅ Filter validation
- ✅ Pagination logic
- ✅ Response structure
- ✅ Record ID formats

## ❓ Common Issues

| Issue | Solution |
|-------|----------|
| No results | Try shorter search term, check filters |
| Slow results | Search results narrowed by Type/Status first |
| Special chars not matching | Automatically escaped - search naturally |
| Wrong pagination | Use Next/Previous buttons, not direct page input |

## 📚 Documentation

- **Full Guide**: [SEARCH-FEATURE.md](./SEARCH-FEATURE.md)
- **Implementation**: [SEARCH-IMPLEMENTATION-SUMMARY.md](./SEARCH-IMPLEMENTATION-SUMMARY.md)
- **Code**: `backend/src/routes/legacyAssets.js`
- **Component**: `frontend/src/app/pages/legacy-assets.component.ts`
- **Tests**: `backend/tests/asset-register-search.test.cjs`

---

**Last Updated:** 2024-11-22  
**Version:** 1.0  
**Status:** ✅ Production Ready
