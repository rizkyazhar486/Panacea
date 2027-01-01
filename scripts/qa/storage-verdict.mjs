// /api/health indicators only. Never log the response or infer device delivery.
// PANACEA_REQUIRE_STORAGE=1 node scripts/qa/verify-deployed-sha.mjs <main-sha>
export function storageVerdict(health) {
  if (health?.ok === false) return 'service-unhealthy'
  if (health?.penyimpanan === 'berkas') return 'ephemeral'
  const save = health?.simpan
  if (save?.mendekatiBatas === true) return 'near-limit'
  if (Number.isSafeInteger(save?.gagalBeruntun) && save.gagalBeruntun > 0) return 'save-failures'
  if (health?.penyimpananSehat === false) return 'unhealthy'
  if (health?.ok !== true || health.penyimpanan !== 'mongo' || health.penyimpananSehat !== true ||
      save?.gagalBeruntun !== 0 || save.mendekatiBatas !== false) return 'unknown'
  return 'healthy'
}
