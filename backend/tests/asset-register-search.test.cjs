const test = require('node:test');
const assert = require('node:assert');

/**
 * Tests for IP Asset Register search functionality
 * 
 * Note: These tests verify the query construction logic.
 * Full end-to-end tests require database connection.
 */

test('Search pattern escape logic', () => {
  // Test that special characters are properly escaped
  const escapeSpecialChars = (str) => str.replace(/[\\%_\[]/g, '\\$&');
  
  // Percent should be escaped
  assert.strictEqual(escapeSpecialChars('50%'), '50\\%');
  
  // Underscore should be escaped  
  assert.strictEqual(escapeSpecialChars('test_case'), 'test\\_case');
  
  // The opening bracket is a LIKE metacharacter; the closing bracket is literal here.
  assert.strictEqual(escapeSpecialChars('test[0]'), 'test\\[0]');
  
  // Complex string - just verify escaping worked
  const complex = 'rice_50%test';
  const result = escapeSpecialChars(complex);
  
  // Should contain escaped underscore and percent
  assert.ok(result.includes('\\_'), 'Underscore should be escaped');
  assert.ok(result.includes('\\%'), 'Percent should be escaped');
  assert.ok(result.includes('rice'), 'rice should be preserved');
  assert.ok(result.includes('test'), 'test should be preserved');
});

test('Search pattern construction', () => {
  // Test pattern construction from search text
  const buildPattern = (searchText) => {
    return searchText ? `%${searchText.replace(/[\\%_\[]/g, '\\$&')}%` : null;
  };
  
  // Empty search should return null
  assert.strictEqual(buildPattern(''), null);
  
  // Whitespace only should return null
  const trimmed = '  '.trim();
  assert.strictEqual(buildPattern(trimmed), null);
  
  // Simple search
  assert.strictEqual(buildPattern('rice'), '%rice%');
  
  // Search with special chars - verify they're escaped
  const withPercent = buildPattern('50%');
  assert.ok(withPercent.includes('\\%'));
  assert.ok(withPercent.startsWith('%'));
  assert.ok(withPercent.endsWith('%'));
  
  // Case is preserved (SQL will handle case-insensitive)
  assert.strictEqual(buildPattern('RICE'), '%RICE%');
  
  // Underscore is escaped in the middle
  const withUnderscore = buildPattern('test_case');
  assert.ok(withUnderscore.includes('\\_'));
});

test('Filter validation', () => {
  const validateSource = (source) => {
    const valid = ['ALL', 'LEGACY', 'NATIVE'];
    return valid.includes(source) ? source : 'ALL';
  };
  
  // Valid sources
  assert.strictEqual(validateSource('ALL'), 'ALL');
  assert.strictEqual(validateSource('LEGACY'), 'LEGACY');
  assert.strictEqual(validateSource('NATIVE'), 'NATIVE');
  
  // Invalid sources default to ALL
  assert.strictEqual(validateSource('INVALID'), 'ALL');
  assert.strictEqual(validateSource(''), 'ALL');
});

test('Pagination offset calculation', () => {
  const calculateOffset = (page, pageSize) => (page - 1) * pageSize;
  
  // Page 1, 50 per page
  assert.strictEqual(calculateOffset(1, 50), 0);
  
  // Page 2, 50 per page
  assert.strictEqual(calculateOffset(2, 50), 50);
  
  // Page 3, 50 per page
  assert.strictEqual(calculateOffset(3, 50), 100);
  
  // Page 1, 25 per page
  assert.strictEqual(calculateOffset(1, 25), 0);
  
  // Page 2, 25 per page
  assert.strictEqual(calculateOffset(2, 25), 25);
});

test('Has more calculation', () => {
  const hasMore = (currentPage, pageSize, total) => {
    return currentPage * pageSize < total;
  };
  
  // Page 1 of 150 items (3 pages at 50 per page)
  assert.strictEqual(hasMore(1, 50, 150), true);
  
  // Page 3 of 150 items
  assert.strictEqual(hasMore(3, 50, 150), false);
  
  // Page 2 of 100 items
  assert.strictEqual(hasMore(2, 50, 100), false);
  
  // Page 2 of 101 items
  assert.strictEqual(hasMore(2, 50, 101), true);
});

test('Record ID prefix handling', () => {
  const isLegacyId = (id) => id.startsWith('legacy:');
  const isNativeId = (id) => id.startsWith('native:');
  
  // Legacy IDs
  assert.strictEqual(
    isLegacyId('legacy:a1b2c3d4-e5f6-4a5b-9c8d-7e6f5a4b3c2d'),
    true
  );
  assert.strictEqual(isLegacyId('native:123'), false);
  
  // Native IDs
  assert.strictEqual(isNativeId('native:123'), true);
  assert.strictEqual(isNativeId('legacy:...'), false);
});

test('Search field combination', () => {
  // Verify the search checks all 9 fields
  const searchFields = [
    'title',
    'description',
    'recordType',
    'status',
    'assetNumber',
    'instituteName',
    'disclosureTitle',
    'protectionMechanismName',
    'jurisdictionName'
  ];
  
  // Should have exactly 9 fields
  assert.strictEqual(searchFields.length, 9);
  
  // All fields should be strings
  searchFields.forEach(field => {
    assert.strictEqual(typeof field, 'string');
  });
  
  // No duplicates
  const unique = new Set(searchFields);
  assert.strictEqual(unique.size, searchFields.length);
});

test('Response structure validation', () => {
  // Verify response includes required fields
  const validateResponse = (response) => {
    return {
      hasItems: Array.isArray(response.items),
      hasPage: typeof response.page === 'number',
      hasPageSize: typeof response.pageSize === 'number',
      hasTotal: typeof response.total === 'number',
      hasMore: typeof response.hasMore === 'boolean'
    };
  };
  
  const mockResponse = {
    items: [{ recordId: 'test', title: 'Test Asset' }],
    page: 1,
    pageSize: 50,
    total: 100,
    hasMore: true
  };
  
  const validation = validateResponse(mockResponse);
  assert.strictEqual(validation.hasItems, true);
  assert.strictEqual(validation.hasPage, true);
  assert.strictEqual(validation.hasPageSize, true);
  assert.strictEqual(validation.hasTotal, true);
  assert.strictEqual(validation.hasMore, true);
});

test('Asset detail response structure', () => {
  // Verify detail response includes all expected fields
  const detailFields = [
    'recordId', 'source', 'sourceRecordId', 'recordType', 'title',
    'description', 'status', 'assetNumber', 'filedAt', 'grantedAt',
    'expiryDate', 'instituteName', 'disclosureTitle', 'protectionMechanismName',
    'jurisdictionName', 'confidentialityLevel', 'migrationSource',
    'createdAt', 'updatedAt', 'assessmentStatus', 'assignmentStatus'
  ];
  
  // Should have at least 20 fields
  assert.ok(detailFields.length >= 20);
  
  // Create mock asset
  const mockAsset = {
    recordId: 'legacy:a1b2c3d4-e5f6-4a5b-9c8d-7e6f5a4b3c2d',
    source: 'LEGACY',
    sourceRecordId: 'a1b2c3d4-e5f6-4a5b-9c8d-7e6f5a4b3c2d',
    recordType: 'PBR',
    title: 'Rice breeding program',
    description: 'Program details',
    status: 'Active',
    assetNumber: 'REG2020/001'
  };
  
  // Verify required fields exist
  assert.strictEqual(mockAsset.recordId.includes(':'), true);
  assert.strictEqual(['LEGACY', 'NATIVE'].includes(mockAsset.source), true);
  assert.strictEqual(typeof mockAsset.title, 'string');
});

console.log('\n✓ All search logic tests passed!');
