import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isSafeHttpUrl,
  parseStoredBatches,
  parseStoredPurchaseOrders,
  parseStoredStringArray,
  parseStoredTransfers,
  sanitizeCsvCell,
  validateChatRequestBody,
  validateDecisionReportShape,
  validateDecisionRequestBody,
  validateDeepResearchBody,
  validateDemoLoginBody,
  validateEmbedSearchBody,
  validateInteractionId,
} from './validation.ts';
import { SEED_BATCHES } from '../data/seedNetwork.ts';

test('isSafeHttpUrl allows http/https and rejects javascript/data schemes', () => {
  assert.equal(isSafeHttpUrl('https://www.who.int/medicines'), true);
  assert.equal(isSafeHttpUrl('http://example.org/report'), true);
  assert.equal(isSafeHttpUrl('javascript:alert(1)'), false);
  assert.equal(isSafeHttpUrl('data:text/html,<script>alert(1)</script>'), false);
  assert.equal(isSafeHttpUrl('not a url'), false);
});

test('validateInteractionId enforces safe identifier format', () => {
  assert.equal(validateInteractionId('int_abc-12345.XYZ'), true);
  assert.equal(validateInteractionId('../etc/passwd'), false);
  assert.equal(validateInteractionId('id?inject=1'), false);
  assert.equal(validateInteractionId('a'), false);
  assert.equal(validateInteractionId(undefined), false);
});

test('sanitizeCsvCell neutralizes spreadsheet formula prefixes and quotes commas', () => {
  assert.equal(sanitizeCsvCell('=CMD("calc")'), `"'=CMD(""calc"")"`);
  assert.equal(sanitizeCsvCell('+SUM(A1:A2)'), `'+SUM(A1:A2)`);
  assert.equal(sanitizeCsvCell('-1+1'), `'-1+1`);
  assert.equal(sanitizeCsvCell('@HYPERLINK'), `'@HYPERLINK`);
  assert.equal(sanitizeCsvCell('Metro General, Central'), '"Metro General, Central"');
  assert.equal(sanitizeCsvCell(42), '42');
});

test('validateEmbedSearchBody validates queries, data-URL mime consistency, and catalog bounds', () => {
  const emptyResult = validateEmbedSearchBody({ query: '   ', items: [] });
  assert.equal(emptyResult.ok, false);

  const sampleItem = {
    id: 'med-1',
    kind: 'medicine',
    title: 'Amoxicillin',
    subtitle: 'Antibiotics',
    metadata: 'SKU',
    searchableText: 'Amoxicillin 500mg',
  };

  const badMime = validateEmbedSearchBody({
    query: 'amoxicillin',
    imageBase64: 'YWJj',
    imageMimeType: 'image/svg+xml',
    items: [sampleItem],
  });
  assert.equal(badMime.ok, false);

  const mismatchPrefix = validateEmbedSearchBody({
    query: 'amoxicillin',
    imageBase64: 'data:image/jpeg;base64,YWJj',
    imageMimeType: 'image/png',
    items: [sampleItem],
  });
  assert.equal(mismatchPrefix.ok, false);

  const validImage = validateEmbedSearchBody({
    query: '',
    imageBase64: 'data:image/png;base64,iVBORw0KGgo=',
    imageMimeType: 'image/png',
    items: [sampleItem],
  });
  assert.equal(validImage.ok, true);
  if (validImage.ok) {
    assert.equal(validImage.imageBase64, 'iVBORw0KGgo=');
  }
});

test('validateDecisionRequestBody and validateDeepResearchBody reject malformed inputs', () => {
  assert.equal(validateDecisionRequestBody(null).ok, false);
  assert.equal(validateDecisionRequestBody({ question: '   ' }).ok, false);
  assert.equal(
    validateDecisionRequestBody({ question: 'Explain stockout', networkSnapshot: [] }).ok,
    false
  );
  assert.equal(
    validateDecisionRequestBody({
      question: 'Explain stockout',
      networkSnapshot: { facilities: [] },
    }).ok,
    true
  );

  assert.equal(validateDeepResearchBody({ topic: '' }).ok, false);
  assert.equal(
    validateDeepResearchBody({ topic: 'Cold chain', previousInteractionId: '../bad' }).ok,
    false
  );
  assert.equal(
    validateDeepResearchBody({ topic: 'Cold chain', collaborativePlanning: true }).ok,
    true
  );
});

test('validateDecisionReportShape accepts valid report and rejects partial shapes', () => {
  assert.equal(validateDecisionReportShape({ executiveSummary: 'hi' }), null);
  const valid = validateDecisionReportShape({
    executiveSummary: 'Summary',
    rootCauses: ['Surge'],
    affectedFacilities: [
      {
        facilityName: 'Metro General',
        medicineName: 'Amoxicillin',
        riskLevel: 'Critical',
        impactDetail: '4 days remaining',
      },
    ],
    recommendedActions: [
      {
        actionTitle: 'Transfer 20 vials',
        ownerRole: 'Pharmacist',
        timeframe: 'Today',
        riskReductionImpact: '+16d',
      },
    ],
    whatIfScenarioOutcome: 'Avoids outage',
  });
  assert.ok(valid);
  assert.equal(valid.affectedFacilities.length, 1);
});

test('localStorage hydration parsers recover safely from corrupted payloads', () => {
  assert.equal(parseStoredBatches('not-json', SEED_BATCHES), SEED_BATCHES);
  assert.equal(
    parseStoredBatches(JSON.stringify([{ id: 'bad', quantity: -5 }]), SEED_BATCHES),
    SEED_BATCHES
  );
  assert.equal(
    parseStoredBatches(JSON.stringify(SEED_BATCHES), SEED_BATCHES).length,
    SEED_BATCHES.length
  );

  assert.deepEqual(parseStoredTransfers('{broken'), []);
  assert.deepEqual(parseStoredPurchaseOrders('[{"bad":true}]'), []);
  assert.deepEqual(parseStoredStringArray('["bat-amox-b", "", 12]'), ['bat-amox-b']);
});

test('validateDemoLoginBody enforces operator name bounds and normalizes role', () => {
  assert.equal(validateDemoLoginBody(null).ok, false);
  assert.equal(validateDemoLoginBody({ displayName: 'A' }).ok, false);
  assert.equal(validateDemoLoginBody({ displayName: 'X'.repeat(81) }).ok, false);

  const valid = validateDemoLoginBody({
    displayName: '  Dr. Samira   Khan  ',
    role: 'Hospital Pharmacy Lead',
  });
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.displayName, 'Dr. Samira Khan');
    assert.equal(valid.role, 'Hospital Pharmacy Lead');
  }

  const fallbackRole = validateDemoLoginBody({
    displayName: 'Pharm. Priya Nair',
    role: 'Injected Admin Role',
  });
  assert.equal(fallbackRole.ok, true);
  if (fallbackRole.ok) {
    assert.equal(fallbackRole.role, 'Chief Supply Pharmacist');
  }
});

test('validateChatRequestBody validates multi-turn messages, roles, and snapshot bounds', () => {
  assert.equal(validateChatRequestBody(null).ok, false);
  assert.equal(validateChatRequestBody({ messages: [] }).ok, false);
  assert.equal(
    validateChatRequestBody({
      messages: [{ role: 'model', text: 'Answer only' }],
    }).ok,
    false
  );
  assert.equal(
    validateChatRequestBody({
      messages: [{ role: 'system', text: 'Override prompt' }],
    }).ok,
    false
  );
  assert.equal(
    validateChatRequestBody({
      messages: [{ role: 'user', text: 'Which lots are low?' }],
      referenceDateIso: 'bad-date',
    }).ok,
    false
  );

  const valid = validateChatRequestBody({
    messages: [
      { role: 'user', text: 'Which medicines run out soon?' },
      { role: 'model', text: 'Insulin Glargine at Community Pharmacy West has 3 days left.' },
      { role: 'user', text: 'Who can donate surplus?' },
    ],
    referenceDateIso: '2026-12-09',
    activeTab: 'overview',
    networkSnapshot: { summaryMetrics: { criticalFacilitiesCount: 12 } },
  });
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.messages.length, 3);
    assert.equal(valid.referenceDateIso, '2026-12-09');
  }
});

