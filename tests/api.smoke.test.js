const assert = require('assert');
const http = require('http');
const { MongoMemoryServer } = require('mongodb-memory-server');
const app = require('../src/app');
const { disconnectDB } = require('../src/config/db');
const { runSeed } = require('../src/seed/seed');

async function req(baseUrl, path, { method = 'GET', token, body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
    redirect: 'manual',
  });
  let data = null;
  const ct = res.headers.get('content-type') || '';
  if (ct.includes('application/json')) {
    data = await res.json();
  }
  return { status: res.status, data, headers: res.headers };
}

async function main() {
  const mongo = await MongoMemoryServer.create();
  const uri = mongo.getUri();
  await runSeed({ closeConnection: false, uriOverride: uri });

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    console.log('[Test] 1. Health check...');
    const health = await req(baseUrl, '/api/health');
    assert.strictEqual(health.status, 200);

    console.log('[Test] 2. Challenge 3: RBAC 401/403 enforcement...');
    const unauthAdmin = await req(baseUrl, '/api/admin/analytics');
    assert.strictEqual(unauthAdmin.status, 401);
    const unauthAppts = await req(baseUrl, '/api/appointments/my');
    assert.strictEqual(unauthAppts.status, 401);
    const unauthSlots = await req(baseUrl, '/api/slots');
    assert.strictEqual(unauthSlots.status, 401);

    // Login as Patient, Doctor, Admin
    const patientLogin = await req(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'patient@caresync.com', password: 'Patient@1234' },
    });
    assert.strictEqual(patientLogin.status, 200);
    const patientToken = patientLogin.data.token;

    const doctorLogin = await req(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'farhana.rahman@caresync.com', password: 'Doctor@1234' },
    });
    assert.strictEqual(doctorLogin.status, 200);
    const doctorToken = doctorLogin.data.token;

    const adminLogin = await req(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'admin@caresync.com', password: 'Admin@1234' },
    });
    assert.strictEqual(adminLogin.status, 200);
    const adminToken = adminLogin.data.token;

    // Patient denied admin & operator endpoints
    const patientAdmin = await req(baseUrl, '/api/admin/analytics', { token: patientToken });
    assert.strictEqual(patientAdmin.status, 403);
    const patientSlots = await req(baseUrl, '/api/slots', { token: patientToken });
    assert.strictEqual(patientSlots.status, 403);

    // Doctor denied admin endpoints
    const doctorAdmin = await req(baseUrl, '/api/admin/analytics', { token: doctorToken });
    assert.strictEqual(doctorAdmin.status, 403);

    console.log('[Test] 3. Challenge 4: Compound query, filtering & pagination...');
    const doctorsRes = await req(baseUrl, '/api/doctors?department=Cardiology&minFee=1000&maxFee=1600&sort=fee_asc&page=1&limit=2');
    assert.strictEqual(doctorsRes.status, 200);
    assert.ok(doctorsRes.data.doctors.length >= 1);
    assert.ok(doctorsRes.data.doctors.every((d) => d.department === 'Cardiology' && d.consultationFee >= 1000 && d.consultationFee <= 1600));
    assert.strictEqual(doctorsRes.data.pagination.limit, 2);

    const firstDoctorId = doctorsRes.data.doctors[0]._id;

    console.log('[Test] 4. Challenge 1: Aggregation Pipeline (GET /api/analytics/operator)...');
    const opAnalytics = await req(baseUrl, '/api/analytics/operator', { token: doctorToken });
    assert.strictEqual(opAnalytics.status, 200);
    assert.ok(opAnalytics.data.summary.totalRevenue > 0, 'Expected doctor totalRevenue > 0');
    assert.ok(Array.isArray(opAnalytics.data.monthlyVolume) && opAnalytics.data.monthlyVolume.length >= 1);
    assert.ok(opAnalytics.data.perDoctor.length === 1);

    const adminAnalytics = await req(baseUrl, '/api/admin/analytics', { token: adminToken });
    assert.strictEqual(adminAnalytics.status, 200);
    assert.ok(adminAnalytics.data.overview.totalRevenue > 0);
    assert.strictEqual(adminAnalytics.data.overview.pendingVerifications, 1);

    console.log('[Test] 5. Challenge 2: Slot overlap prevention & double-booking collision...');
    const tomorrow = new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10);
    const createdSlot = await req(baseUrl, '/api/slots', {
      method: 'POST',
      token: doctorToken,
      body: { date: tomorrow, startTime: '14:00', endTime: '14:30', fee: 1500, mode: 'Online' },
    });
    assert.strictEqual(createdSlot.status, 201);

    const overlapSlot = await req(baseUrl, '/api/slots', {
      method: 'POST',
      token: doctorToken,
      body: { date: tomorrow, startTime: '14:15', endTime: '14:45', fee: 1500, mode: 'Online' },
    });
    assert.strictEqual(overlapSlot.status, 409);

    // Patient books slot and pays via sandbox flow
    const booking = await req(baseUrl, '/api/appointments', {
      method: 'POST',
      token: patientToken,
      body: { slotId: createdSlot.data.slot._id, symptoms: 'Mild chest tightness' },
    });
    assert.strictEqual(booking.status, 201);

    const payInit = await req(baseUrl, '/api/payments/init', {
      method: 'POST',
      token: patientToken,
      body: { appointmentId: booking.data.appointment._id },
    });
    assert.strictEqual(payInit.status, 200);
    assert.ok(payInit.data.transactionId);

    const paySuccess = await req(
      baseUrl,
      `/api/payments/success?tran_id=${encodeURIComponent(payInit.data.transactionId)}`
    );
    assert.strictEqual(paySuccess.status, 302);
    assert.ok(paySuccess.headers.get('location').includes('/payment/success'));

    // Second booking attempt on the same now-Confirmed slot must fail with 409
    const doubleBook = await req(baseUrl, '/api/appointments', {
      method: 'POST',
      token: patientToken,
      body: { slotId: createdSlot.data.slot._id, symptoms: 'Duplicate attempt' },
    });
    assert.strictEqual(doubleBook.status, 409);

    console.log('[Test] 6. AI Health Assistant triage...');
    const aiRes = await req(baseUrl, '/api/ai/triage', {
      method: 'POST',
      body: { message: 'I have recurring chest palpitations and high blood pressure.' },
    });
    assert.strictEqual(aiRes.status, 200);
    assert.strictEqual(aiRes.data.recommendedDepartment, 'Cardiology');
    assert.ok(aiRes.data.recommendedDoctors.length >= 1);
    assert.ok(aiRes.data.disclaimer.length > 20);

    console.log('[Test] 7. Password policy validation...');
    const weakPwd = await req(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: { name: 'Weak User', email: 'weak@example.com', password: 'password' },
    });
    assert.strictEqual(weakPwd.status, 400);

    console.log('[Test] 8. Wishlist toggle, Admin Departments CRUD & Contact ticket...');
    const wish = await req(baseUrl, `/api/profile/wishlist/${firstDoctorId}`, {
      method: 'POST',
      token: patientToken,
    });
    assert.strictEqual(wish.status, 200);

    const newDept = await req(baseUrl, '/api/admin/departments', {
      method: 'POST',
      token: adminToken,
      body: {
        name: 'Ophthalmology',
        description: 'Comprehensive eye exams, cataract consultation, and retinal care.',
        commonConditions: ['Dry Eyes', 'Cataract', 'Glaucoma'],
      },
    });
    assert.strictEqual(newDept.status, 201);
    const listDepts = await req(baseUrl, '/api/admin/departments', { token: adminToken });
    assert.strictEqual(listDepts.status, 200);
    assert.ok(listDepts.data.departments.some((d) => d.name === 'Ophthalmology'));
    const toggledDept = await req(baseUrl, `/api/admin/departments/${newDept.data.department._id}`, {
      method: 'PATCH',
      token: adminToken,
      body: { isActive: false },
    });
    assert.strictEqual(toggledDept.status, 200);
    assert.strictEqual(toggledDept.data.department.isActive, false);
    const deletedDept = await req(baseUrl, `/api/admin/departments/${newDept.data.department._id}`, {
      method: 'DELETE',
      token: adminToken,
    });
    assert.strictEqual(deletedDept.status, 200);

    const ticket = await req(baseUrl, '/api/contact', {
      method: 'POST',
      body: {
        name: 'Test Patient',
        email: 'test@example.com',
        subject: 'Insurance Invoice',
        message: 'Need guidance downloading PDF receipt.',
      },
    });
    assert.strictEqual(ticket.status, 201);

    console.log('\n✅ ALL 8 CARESYNC SERVER VERIFICATION TESTS PASSED!');
  } finally {
    server.close();
    await disconnectDB();
    await mongo.stop();
  }
}

main().catch((err) => {
  console.error('❌ Test failed:', err);
  process.exit(1);
});
