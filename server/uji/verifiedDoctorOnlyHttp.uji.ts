// Real HTTP test: a second opinion, an operation and a SATUSEHAT record need a doctor with a verified licence. Running
// the service is no clinical authority, so an owner account passes only when it is registered as a verified doctor.
// Synthetic accounts and patients; "verified" here is a test fixture, not a credential check.
import assert from 'node:assert/strict'
import { startIsolatedServer } from './support/isolatedServer.ts'

async function withOwner(ownerRole: 'pasien' | 'dokter') {
  const srv = await startIsolatedServer(`verified-doctor-${ownerRole}`, 'owner@example.test', { env: { SATUSEHAT_CLIENT_ID: '', SATUSEHAT_CLIENT_SECRET: '' } })
  try {
    const login = async (email: string, role: string) => {
      const res = await srv.call('POST', '/api/auth/dev-login', undefined, { email, role, name: email })
      assert.equal(res.status, 200)
      return res.body as { token: string; user: { id: string } }
    }
    const owner = await login('owner@example.test', ownerRole)
    const doctor = await login('doctor@example.test', 'dokter')
    const unverified = await login('unverified@example.test', 'dokter')
    const nurse = await login('nurse@example.test', 'pasien')
    const patient = await login('patient@example.test', 'pasien')
    const verify = async (id: string, status: string) => assert.equal((await srv.call('POST', `/api/doctors/${id}/verify`, owner.token, { status })).status, 200)
    await verify(doctor.user.id, 'verified')
    assert.equal((await srv.call('POST', '/api/owner/staff-role', owner.token, { userId: nurse.user.id, role: 'perawat' })).status, 200)
    assert.equal((await srv.call('POST', '/api/clinical/patient', doctor.token, { patient: { id: 'synthetic-a', name: 'Synthetic A', sex: 'P', dob: '1991-02-03' } })).status, 200)
    assert.equal((await srv.call('POST', '/api/owner/staff-assignments', owner.token, { userId: nurse.user.id, patientId: 'synthetic-a' })).status, 200)
    const record = { id: 'emr-1', patientId: 'synthetic-a', createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z', signedAt: '2026-12-01T01:00:00.000Z',
      anamnesis: { keluhanUtama: 'synthetic' }, physicalExam: { general: '', vitalsNote: '', perSystem: '', doctorVerified: false }, problems: [{ id: 'p1', title: 'Synthetic' }], plan: [], references: [] }
    assert.equal((await srv.call('POST', '/api/clinical/record', doctor.token, { patientId: 'synthetic-a', record })).status, 200)
    const ask = async () => (await srv.call('POST', '/api/second-opinion', patient.token, { symptoms: 'Synthetic symptoms' })).body.request.id as string

    let hour = 0
    const operation = () => {
      const startMs = Date.UTC(2030, 0, 1) + hour++ * 3 * 3_600_000
      return { patientUserId: 'synthetic-a', procedureName: 'Synthetic procedure', operatingRoomId: 'OR-1', surgeonUserId: doctor.user.id, anesthesiologistUserId: 'anes-1', startMs, endMs: startMs + 3_600_000,
        surgeonPrivileged: true, anesthesiologistPrivileged: true, equipmentAvailable: true, sterileInstrumentsReady: true, postOpBedAvailable: true }
    }
    const surgeries = '/api/orchestration/surgeries'
    const proposalId = async () => (await srv.call('POST', `${surgeries}/emergency-proposals`, doctor.token, operation())).body.proposal.proposalId as string
    // One row per doctor-only step. Every call is valid in itself, so a refusal can only be about who asks.
    const steps = async () => [
      ['second opinion', `/api/second-opinion/${await ask()}/complete`, { finalOpinion: 'Synthetic opinion' }],
      ['schedule', surgeries, operation()],
      ['propose emergency', `${surgeries}/emergency-proposals`, operation()],
      ['confirm emergency', `${surgeries}/emergency-proposals/${await proposalId()}/confirm`, {}],
      ['SATUSEHAT', '/api/satusehat/encounter', { patient: { id: 'synthetic-a' }, record: { id: 'emr-1' } }],
    ] as const
    const refused = async (who: string, token: string) => {
      assert.deepEqual((await srv.call('GET', '/api/doctors/me', token)).body, { verifiedDoctor: false }, who)
      for (const [name, path, body] of await steps()) {
        const r = await srv.call('POST', path, token, body)
        assert.deepEqual([r.status, r.body.error], [403, 'verified_doctor_required'], `${who}: ${name}`)
      }
    }
    const allowed = async (who: string, token: string) => {
      assert.deepEqual((await srv.call('GET', '/api/doctors/me', token)).body, { verifiedDoctor: true }, who)
      for (const [name, path, body] of await steps()) {
        const r = await srv.call('POST', path, token, body)
        assert.ok(r.status === 200 || r.status === 201, `${who}: ${name} ${r.status} ${JSON.stringify(r.body).slice(0, 200)}`)
      }
    }

    await allowed('verified doctor', doctor.token)
    await refused('owner', owner.token)
    await refused('unverified doctor', unverified.token)
    await refused('nurse on the care team', nurse.token)
    await refused('patient', patient.token)
    for (const [, path, body] of await steps()) assert.equal((await srv.call('POST', path, undefined, body)).status, 401)

    // The owner keeps the work of running the service either way.
    assert.equal((await srv.call('GET', '/api/doctors', owner.token)).status, 200)
    assert.equal((await srv.call('GET', '/api/satusehat/status', owner.token)).status, 200)
    await verify(owner.user.id, 'verified')
    // A "verified" mark on an account that is not registered as a doctor opens nothing.
    if (ownerRole === 'dokter') await allowed('owner who is a verified doctor', owner.token)
    else await refused('owner with a mark but no doctor registration', owner.token)
    await verify(doctor.user.id, 'pending')
    assert.equal((await srv.call('POST', surgeries, doctor.token, operation())).status, 403, 'losing the verification closes the step')
  } finally {
    await srv.stop()
  }
}
await withOwner('pasien')
await withOwner('dokter')
console.log('verifiedDoctorOnlyHttp OK')
