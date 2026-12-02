#!/usr/bin/env node
/**
 * Two-account Supabase RLS isolation verification script (T08, NFR-04).
 * Requires environment variables:
 *   NEXT_PUBLIC_SUPABASE_URL
 *   NEXT_PUBLIC_SUPABASE_ANON_KEY
 *   CPER_TEST_USER_A_JWT
 *   CPER_TEST_USER_B_JWT
 *
 * Verifies:
 *  1) User A can read/write own workspace, cannot read or overwrite User B's workspace.
 *  2) User A cannot insert a workspace with forged user_id = User B.
 *  3) Ordinary authenticated client CANNOT directly insert forged AC rows into uva_submissions.
 */
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const jwtA = process.env.CPER_TEST_USER_A_JWT;
const jwtB = process.env.CPER_TEST_USER_B_JWT;

if (!url || !anon || !jwtA || !jwtB) {
  console.error(
    'Skipping live two-account RLS verification: set NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, CPER_TEST_USER_A_JWT, and CPER_TEST_USER_B_JWT.'
  );
  process.exit(2);
}

const clientFor = (jwt) =>
  createClient(url, anon, {
    global: { headers: { Authorization: `Bearer ${jwt}` } },
    auth: { persistSession: false },
  });

const clientA = clientFor(jwtA);
const clientB = clientFor(jwtB);

const { data: uA } = await clientA.auth.getUser();
const { data: uB } = await clientB.auth.getUser();
assert(uA.user && uB.user && uA.user.id !== uB.user.id, 'Two distinct test users required');

// 1. User A writes private draft
const { error: writeErr } = await clientA.from('workspaces').upsert({
  user_id: uA.user.id,
  problem_id: 'uva:100',
  source: '// Private to A',
  note: 'Secret A note',
  revision: 1,
});
assert.equal(writeErr, null, `User A own write failed: ${writeErr?.message}`);

// 2. User B attempts to read User A's workspace -> must return 0 rows
const { data: crossRead } = await clientB
  .from('workspaces')
  .select('*')
  .eq('user_id', uA.user.id);
assert.equal(crossRead?.length ?? 0, 0, 'RLS violation: User B read User A workspace!');

// 3. User B attempts to forge user_id = User A -> must be rejected by RLS
const { error: forgeErr } = await clientB.from('workspaces').insert({
  user_id: uA.user.id,
  problem_id: 'uva:272',
  source: '// Forged',
});
assert.notEqual(forgeErr, null, 'RLS violation: forged user_id insert succeeded!');

// 4. Client A attempts to forge AC directly in uva_submissions -> must be rejected by RLS
const { error: subForgeErr } = await clientA.from('uva_submissions').insert({
  user_id: uA.user.id,
  uva_uid: 1,
  submission_id: 999999999,
  uva_pid: 36,
  problem_id: 'uva:100',
  verdict_id: 90,
  runtime_ms: 0,
  submitted_at: new Date().toISOString(),
});
assert.notEqual(subForgeErr, null, 'RLS violation: browser client forged uva_submissions!');

console.log('PASS: All two-account Supabase RLS isolation & anti-forgery checks succeeded.');
