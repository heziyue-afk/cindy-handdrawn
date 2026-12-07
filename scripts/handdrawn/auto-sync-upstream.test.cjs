'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  parseUpstreamTags,
  parseMergeTreeConflicts,
  selectSyncTarget,
  shouldSkipPreviousAttempt,
} = require('./auto-sync-upstream.cjs');

test('parseUpstreamTags sorts descending and prioritizes channel match and peeled tags', () => {
  const sample = [
    '1111111111111111111111111111111111111111\trefs/tags/v0.1.165-beta',
    '2222222222222222222222222222222222222222\trefs/tags/v0.1.166',
    '3333333333333333333333333333333333333333\trefs/tags/v0.1.166-beta',
    '4444444444444444444444444444444444444444\trefs/tags/v0.1.166-beta^{}',
    '5555555555555555555555555555555555555555\trefs/tags/v0.1.168-canary',
  ].join('\n');
  const tags = parseUpstreamTags(sample, 'beta');
  assert.deepEqual(
    tags.map((t) => ({ version: t.version, tag: t.tag, sha: t.sha })),
    [
      { version: '0.1.166', tag: 'v0.1.166-beta', sha: '4444444444444444444444444444444444444444' },
      { version: '0.1.165', tag: 'v0.1.165-beta', sha: '1111111111111111111111111111111111111111' },
    ],
  );
});

test('parseMergeTreeConflicts extracts conflicting file paths cleanly', () => {
  const output = [
    'cd77b2b0e0cc5fcb546e268760b1d39f3c06cf05',
    'apps/desktop/src/renderer/features/cc-agent/CCAgentSessionView.tsx',
    'apps/desktop/src/renderer/features/cc-agent/CCAgentSidebarUpper.tsx',
    '',
    'Auto-merging apps/desktop/src/renderer/components/chat/ChatBubble.tsx',
    'CONFLICT (content): Merge conflict in apps/desktop/src/renderer/features/cc-agent/CCAgentSessionView.tsx',
    'CONFLICT (content): Merge conflict in apps/desktop/src/renderer/features/cc-agent/CCAgentSidebarUpper.tsx',
  ].join('\n');
  assert.deepEqual(parseMergeTreeConflicts(output), [
    'apps/desktop/src/renderer/features/cc-agent/CCAgentSessionView.tsx',
    'apps/desktop/src/renderer/features/cc-agent/CCAgentSidebarUpper.tsx',
  ]);
});

test('selectSyncTarget handles exact tag, intermediate tag, waiting tag, and publish-main', () => {
  const tags = [
    { version: '0.1.166', tag: 'v0.1.166-beta', sha: 'b'.repeat(40) },
    { version: '0.1.165', tag: 'v0.1.165-beta', sha: 'a'.repeat(40) },
  ];
  const mainSha = 'c'.repeat(40);

  // Official 0.1.167 has no tag yet, but intermediate 0.1.166 > feed 0.1.165 exists
  const mid = selectSyncTarget({
    officialVersion: '0.1.167',
    feedVersion: '0.1.165',
    feedCommit: '9'.repeat(40),
    upstreamTags: tags,
    originMain: mainSha,
    isAncestor: () => false,
  });
  assert.equal(mid.kind, 'upstream-merge');
  assert.equal(mid.version, '0.1.166');
  assert.equal(mid.waitingOfficialVersion, '0.1.167');

  // Official 0.1.167 has no tag and feed already on 0.1.166 -> waiting-upstream-tag
  const wait = selectSyncTarget({
    officialVersion: '0.1.167',
    feedVersion: '0.1.166',
    feedCommit: mainSha,
    upstreamTags: tags,
    originMain: mainSha,
    isAncestor: () => true,
  });
  assert.equal(wait.kind, 'waiting-upstream-tag');
  assert.equal(wait.targetVersion, '0.1.167');

  // Exact official tag already merged in origin/main -> publish-main
  const pub = selectSyncTarget({
    officialVersion: '0.1.166',
    feedVersion: '0.1.165',
    feedCommit: '9'.repeat(40),
    upstreamTags: tags,
    originMain: mainSha,
    isAncestor: (anc, desc) => anc === 'b'.repeat(40) && desc === mainSha,
  });
  assert.equal(pub.kind, 'publish-main');
  assert.equal(pub.version, '0.1.166');
});

test('shouldSkipPreviousAttempt deduplicates scheduled retries until main/tag changes or manual run', () => {
  const prev = { state: 'conflict', key: '0.1.166:bbb:ccc' };
  assert.equal(shouldSkipPreviousAttempt(prev, '0.1.166:bbb:ccc', false), true);
  assert.equal(shouldSkipPreviousAttempt(prev, '0.1.166:bbb:ccc', true), false);
  assert.equal(shouldSkipPreviousAttempt(prev, '0.1.166:bbb:ddd', false), false);
  assert.equal(shouldSkipPreviousAttempt({ state: 'waiting-upstream-tag', key: '0.1.167::ccc' }, '0.1.167::ccc', false), false);
});
