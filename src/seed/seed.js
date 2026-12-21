const mongoose = require('mongoose');
const { connectDB, disconnectDB } = require('../config/db');
const { hashPassword } = require('../utils/password');
const User = require('../models/User');
const Department = require('../models/Department');
const DoctorProfile = require('../models/DoctorProfile');
const Slot = require('../models/Slot');
const Appointment = require('../models/Appointment');
const Payment = require('../models/Payment');
const SupportTicket = require('../models/SupportTicket');

function formatDateOffset(daysFromToday) {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + daysFromToday);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function monthsAgoDate(monthsAgo, day = 12) {
  const d = new Date();
  d.setMonth(d.getMonth() - monthsAgo);
  d.setDate(day);
  d.setHours(11, 30, 0, 0);
  return d;
}

const DEPARTMENTS_DATA = [
  {
    name: 'Cardiology',
    slug: 'cardiology',
    description:
      'Preventive heart screening, arrhythmia management, hypertension care, and post-cardiac recovery led by board-certified cardiologists.',
    icon: 'HeartPulse',
    commonConditions: ['Hypertension', 'Chest Pain', 'Arrhythmia', 'High Cholesterol', 'Heart Failure'],
    avgWaitTime: '12 mins',
  },
  {
    name: 'Neurology',
    slug: 'neurology',
    description:
      'Comprehensive diagnosis and ongoing care for migraines, stroke rehabilitation, epilepsy, neuropathy, and sleep disorders.',
    icon: 'Brain',
    commonConditions: ['Migraine', 'Epilepsy', 'Vertigo', 'Neuropathy', 'Stroke Recovery'],
    avgWaitTime: '18 mins',
  },
  {
    name: 'Pediatrics',
    slug: 'pediatrics',
    description:
      'Gentle newborn checkups, growth tracking, immunization guidance, childhood allergy care, and acute fever consultations.',
    icon: 'Baby',
    commonConditions: ['Childhood Asthma', 'Vaccination', 'Fever & Flu', 'Growth Delay', 'Ear Infection'],
    avgWaitTime: '10 mins',
  },
  {
    name: 'Dermatology',
    slug: 'dermatology',
    description:
      'Clinical skin, hair, and nail diagnostics covering eczema, acne, psoriasis, fungal infections, and mole screening.',
    icon: 'Sparkles',
    commonConditions: ['Eczema', 'Acne', 'Psoriasis', 'Hair Loss', 'Allergic Rash'],
    avgWaitTime: '14 mins',
  },
  {
    name: 'Orthopedics',
    slug: 'orthopedics',
    description:
      'Evidence-based care for joint pain, sports injuries, spinal alignment, fracture follow-ups, and arthritis rehabilitation.',
    icon: 'Bone',
    commonConditions: ['Knee Pain', 'Back Pain', 'Sports Injury', 'Arthritis', 'Shoulder Stiffness'],
    avgWaitTime: '20 mins',
  },
  {
    name: 'General Medicine',
    slug: 'general-medicine',
    description:
      'Primary adult healthcare for diabetes management, thyroid evaluation, respiratory infections, fatigue, and annual checkups.',
    icon: 'Stethoscope',
    commonConditions: ['Diabetes', 'Thyroid Disorder', 'Persistent Fever', 'Asthma', 'Digestive Care'],
    avgWaitTime: '8 mins',
  },
];

const DOCTORS_DATA = [
  {
    name: 'Dr. Farhana Rahman',
    email: 'farhana.rahman@caresync.com',
    avatar: 'https://images.unsplash.com/photo-1559839734-2b71ea197ec2?auto=format&fit=crop&w=600&q=80',
    title: 'Senior Consultant Cardiologist',
    department: 'Cardiology',
    degrees: 'MBBS, MD (Cardiology), FSCAI',
    registrationNumber: 'BMDC-A-48291',
    experienceYears: 14,
    bio: 'Interventional and preventive cardiologist specializing in hypertension optimization, echocardiographic evaluation, and women’s cardiovascular health.',
    clinicName: 'United Heart & Vascular Clinic',
    city: 'Dhaka',
    address: 'Plot 15, Road 71, Gulshan 2, Dhaka 1212',
    consultationFee: 1500,
    languages: ['English', 'Bengali'],
    availableModes: ['Online', 'In-Person'],
    conditionsTreated: ['Hypertension', 'Chest Pain', 'Arrhythmia', 'Heart Palpitations', 'Cholesterol'],
    isVerified: true,
    verificationStatus: 'Approved',
    featured: true,
    licenseDocumentUrl: 'https://caresync-health.vercel.app/docs/bmdc-48291-license.pdf',
    certificateUrl: 'https://caresync-health.vercel.app/docs/bmdc-48291-md.pdf',
    rating: 4.9,
    reviewCount: 42,
  },
  {
    name: 'Dr. Tanvir Ahmed',
    email: 'tanvir.ahmed@caresync.com',
    avatar: 'https://images.unsplash.com/photo-1612349317150-e413f6a5b16d?auto=format&fit=crop&w=600&q=80',
    title: 'Associate Professor of Neurology',
    department: 'Neurology',
    degrees: 'MBBS, FCPS (Medicine), MD (Neurology)',
    registrationNumber: 'BMDC-A-51904',
    experienceYears: 12,
    bio: 'Clinical neurologist focused on chronic migraine prevention, movement disorders, vertigo diagnostics, and post-stroke motor rehabilitation.',
    clinicName: 'Square Neurosciences Center',
    city: 'Dhaka',
    address: '18/F Bir Uttam Qazi Nuruzzaman Sarak, Panthapath, Dhaka',
    consultationFee: 1600,
    languages: ['English', 'Bengali'],
    availableModes: ['Online', 'In-Person'],
    conditionsTreated: ['Migraine', 'Vertigo', 'Epilepsy', 'Numbness', 'Sleep Disorder'],
    isVerified: true,
    verificationStatus: 'Approved',
    featured: true,
    licenseDocumentUrl: 'https://caresync-health.vercel.app/docs/bmdc-51904-license.pdf',
    certificateUrl: 'https://caresync-health.vercel.app/docs/bmdc-51904-fcps.pdf',
    rating: 4.8,
    reviewCount: 31,
  },
  {
    name: 'Dr. Nusrat Jahan',
    email: 'nusrat.jahan@caresync.com',
    avatar: 'https://images.unsplash.com/photo-1594824476967-48c8b964273f?auto=format&fit=crop&w=600&q=80',
    title: 'Lead Pediatrician & Neonatologist',
    department: 'Pediatrics',
    degrees: 'MBBS, DCH, FCPS (Pediatrics)',
    registrationNumber: 'BMDC-A-60342',
    experienceYears: 10,
    bio: 'Warm, family-centered pediatrician supporting parents through newborn care, childhood respiratory allergies, nutrition planning, and vaccination schedules.',
    clinicName: 'CareKids Family Clinic',
    city: 'Chattogram',
    address: 'House 28, Nasirabad Housing Society, Chattogram',
    consultationFee: 1000,
    languages: ['English', 'Bengali'],
    availableModes: ['Online', 'In-Person'],
    conditionsTreated: ['Fever', 'Asthma', 'Vaccination', 'Pediatric Nutrition', 'Ear Pain'],
    isVerified: true,
    verificationStatus: 'Approved',
    featured: true,
    licenseDocumentUrl: 'https://caresync-health.vercel.app/docs/bmdc-60342-license.pdf',
    certificateUrl: 'https://caresync-health.vercel.app/docs/bmdc-60342-dch.pdf',
    rating: 4.9,
    reviewCount: 54,
  },
  {
    name: 'Dr. Kamrul Hasan',
    email: 'kamrul.hasan@caresync.com',
    avatar: 'https://images.unsplash.com/photo-1537368910025-700350fe46c7?auto=format&fit=crop&w=600&q=80',
    title: 'Senior Consultant Dermatologist',
    department: 'Dermatology',
    degrees: 'MBBS, DDV, MD (Dermatology)',
    registrationNumber: 'BMDC-A-55118',
    experienceYears: 11,
    bio: 'Evidence-based dermatologist helping patients resolve persistent acne, atopic eczema, scalp conditions, pigmentation issues, and chronic urticaria.',
    clinicName: 'Lumina Skin & Laser Institute',
    city: 'Dhaka',
    address: 'Road 11, Banani, Dhaka 1213',
    consultationFee: 1200,
    languages: ['English', 'Bengali'],
    availableModes: ['Online', 'In-Person'],
    conditionsTreated: ['Acne', 'Eczema', 'Psoriasis', 'Hair Loss', 'Skin Allergy'],
    isVerified: true,
    verificationStatus: 'Approved',
    featured: true,
    licenseDocumentUrl: 'https://caresync-health.vercel.app/docs/bmdc-55118-license.pdf',
    certificateUrl: 'https://caresync-health.vercel.app/docs/bmdc-55118-ddv.pdf',
    rating: 4.7,
    reviewCount: 28,
  },
  {
    name: 'Dr. Mahbubul Alam',
    email: 'mahbubul.alam@caresync.com',
    avatar: 'https://images.unsplash.com/photo-1622253692010-333f2da6031d?auto=format&fit=crop&w=600&q=80',
    title: 'Orthopedic & Spine Specialist',
    department: 'Orthopedics',
    degrees: 'MBBS, MS (Orthopedics), AO Fellow',
    registrationNumber: 'BMDC-A-44712',
    experienceYears: 16,
    bio: 'Orthopedic surgeon experienced in non-surgical arthritis management, ligament sports injuries, chronic lumbar pain, and minimally invasive joint care.',
    clinicName: 'Apex Bone & Joint Center',
    city: 'Sylhet',
    address: 'Zindabazar Medical Plaza, Level 4, Sylhet',
    consultationFee: 1400,
    languages: ['English', 'Bengali'],
    availableModes: ['In-Person', 'Online'],
    conditionsTreated: ['Back Pain', 'Knee Pain', 'Arthritis', 'Sports Injury', 'Fracture Care'],
    isVerified: true,
    verificationStatus: 'Approved',
    featured: false,
    licenseDocumentUrl: 'https://caresync-health.vercel.app/docs/bmdc-44712-license.pdf',
    certificateUrl: 'https://caresync-health.vercel.app/docs/bmdc-44712-ms.pdf',
    rating: 4.8,
    reviewCount: 36,
  },
  {
    name: 'Dr. Sharmin Akter',
    email: 'sharmin.akter@caresync.com',
    avatar: 'https://images.unsplash.com/photo-1651008376811-b90baee60c1f?auto=format&fit=crop&w=600&q=80',
    title: 'Consultant Internal & General Medicine',
    department: 'General Medicine',
    degrees: 'MBBS, FCPS (Medicine), MRCP (UK)',
    registrationNumber: 'BMDC-A-62908',
    experienceYears: 9,
    bio: 'Primary care physician dedicated to Type 2 diabetes optimization, thyroid balancing, fatigue workups, respiratory care, and holistic adult wellness.',
    clinicName: 'Evercare Digital Outpatient Hub',
    city: 'Dhaka',
    address: 'Plot 81, Block E, Bashundhara R/A, Dhaka',
    consultationFee: 850,
    languages: ['English', 'Bengali'],
    availableModes: ['Online', 'In-Person'],
    conditionsTreated: ['Diabetes', 'Thyroid', 'Fever', 'Cough', 'Hypertension', 'Fatigue'],
    isVerified: true,
    verificationStatus: 'Approved',
    featured: true,
    licenseDocumentUrl: 'https://caresync-health.vercel.app/docs/bmdc-62908-license.pdf',
    certificateUrl: 'https://caresync-health.vercel.app/docs/bmdc-62908-mrcp.pdf',
    rating: 4.9,
    reviewCount: 64,
  },
  {
    name: 'Dr. Sajid Chowdhury',
    email: 'sajid.chowdhury@caresync.com',
    avatar: 'https://images.unsplash.com/photo-1582750433449-648ed127bb54?auto=format&fit=crop&w=600&q=80',
    title: 'Clinical Cardiologist & Echo Specialist',
    department: 'Cardiology',
    degrees: 'MBBS, D-Card, MD (Cardiology)',
    registrationNumber: 'BMDC-A-66120',
    experienceYears: 8,
    bio: 'Passionate about remote cardiac monitoring, lipid clinics, and early risk stratification for working professionals with family history of heart disease.',
    clinicName: 'Harbour Heart Care',
    city: 'Chattogram',
    address: 'Agrabad Access Road, Chattogram',
    consultationFee: 1100,
    languages: ['English', 'Bengali'],
    availableModes: ['Online', 'In-Person'],
    conditionsTreated: ['Shortness of Breath', 'Blood Pressure', 'ECG Review', 'Chest Tightness'],
    isVerified: true,
    verificationStatus: 'Approved',
    featured: false,
    licenseDocumentUrl: 'https://caresync-health.vercel.app/docs/bmdc-66120-license.pdf',
    certificateUrl: 'https://caresync-health.vercel.app/docs/bmdc-66120-dcard.pdf',
    rating: 4.6,
    reviewCount: 19,
  },
  {
    name: 'Dr. Maliha Hossain',
    email: 'maliha.hossain@caresync.com',
    avatar: 'https://images.unsplash.com/photo-1614608682850-e0d6ed316d47?auto=format&fit=crop&w=600&q=80',
    title: 'Associate Consultant Dermatologist',
    department: 'Dermatology',
    degrees: 'MBBS, MSc (Clinical Dermatology)',
    registrationNumber: 'BMDC-A-71854',
    experienceYears: 5,
    bio: 'Newly applying specialist focusing on evidence-based tele-dermatology, hormonal acne protocols, and pediatric eczema management.',
    clinicName: 'Greenview Medical Associates',
    city: 'Rajshahi',
    address: 'Shaheb Bazar Medical Arcade, Rajshahi',
    consultationFee: 750,
    languages: ['English', 'Bengali'],
    availableModes: ['Online'],
    conditionsTreated: ['Acne', 'Sensitive Skin', 'Rashes', 'Dandruff'],
    isVerified: false,
    verificationStatus: 'Pending',
    featured: false,
    licenseDocumentUrl: 'https://caresync-health.vercel.app/docs/bmdc-71854-license.pdf',
    certificateUrl: 'https://caresync-health.vercel.app/docs/bmdc-71854-msc.pdf',
    rating: 0,
    reviewCount: 0,
  },
];

async function runSeed({ closeConnection = true, uriOverride = undefined } = {}) {
  await connectDB(uriOverride);
  console.log('[Seed] Clearing existing collections...');

  await Promise.all([
    User.deleteMany({}),
    Department.deleteMany({}),
    DoctorProfile.deleteMany({}),
    Slot.deleteMany({}),
    Appointment.deleteMany({}),
    Payment.deleteMany({}),
    SupportTicket.deleteMany({}),
  ]);

  // 1. Departments
  await Department.insertMany(DEPARTMENTS_DATA);

  // 2. Admin (matches PDF submission requirements exactly)
  const adminPasswordHash = await hashPassword('Admin@1234');
  const admin = await User.create({
    name: 'Dr. Rafiqul Islam (Admin)',
    email: 'admin@caresync.com',
    password: adminPasswordHash,
    role: 'Admin',
    avatar: 'https://images.unsplash.com/photo-1612349317150-e413f6a5b16d?auto=format&fit=crop&w=300&q=80',
    phone: '+880 1711-000111',
    city: 'Dhaka',
    bio: 'Chief Medical Operations Administrator overseeing credential verification and clinical quality across CareSync.',
  });

  // 3. Doctors (Operators)
  const doctorPasswordHash = await hashPassword('Doctor@1234');
  const doctorProfiles = [];
  for (const docData of DOCTORS_DATA) {
    const user = await User.create({
      name: docData.name,
      email: docData.email,
      password: doctorPasswordHash,
      role: 'Operator',
      avatar: docData.avatar,
      phone: '+880 1712-' + String(100000 + doctorProfiles.length * 11111),
      city: docData.city,
      bio: docData.bio,
    });

    const profile = await DoctorProfile.create({
      userId: user._id,
      ...docData,
    });
    doctorProfiles.push(profile);
  }

  // 4. Patients (Users)
  const patientPasswordHash = await hashPassword('Patient@1234');
  const patients = await User.create([
    {
      name: 'Arifur Rahman',
      email: 'patient@caresync.com',
      password: patientPasswordHash,
      role: 'User',
      avatar: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=300&q=80',
      phone: '+880 1819-445566',
      city: 'Dhaka',
      bio: 'Software engineer tracking preventive cardiac checkups and seasonal allergy consultations.',
      medicalProfile: {
        bloodGroup: 'B+',
        allergies: 'Penicillin, dust mites',
        chronicConditions: 'Mild hypertension',
        emergencyContact: '+880 1711-889900 (Spouse)',
      },
      wishlist: [doctorProfiles[0]._id, doctorProfiles[5]._id],
    },
    {
      name: 'Sadia Afrin',
      email: 'sadia.afrin@caresync.com',
      password: patientPasswordHash,
      role: 'User',
      avatar: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=300&q=80',
      phone: '+880 1911-334455',
      city: 'Chattogram',
      medicalProfile: {
        bloodGroup: 'O+',
        allergies: 'None known',
        chronicConditions: 'Episodic migraine',
        emergencyContact: '+880 1911-009988 (Parent)',
      },
      wishlist: [doctorProfiles[2]._id],
    },
    {
      name: 'Mehedi Hasan',
      email: 'mehedi.hasan@caresync.com',
      password: patientPasswordHash,
      role: 'User',
      avatar: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=300&q=80',
      phone: '+880 1612-778899',
      city: 'Sylhet',
      medicalProfile: {
        bloodGroup: 'A+',
        allergies: 'Shellfish',
        chronicConditions: 'Lower back disc strain',
        emergencyContact: '+880 1713-223344 (Brother)',
      },
    },
  ]);

  // 5. Upcoming Available Slots for all verified doctors (next 5 days)
  const slotTemplates = [
    { startTime: '09:30', endTime: '10:00', mode: 'Online' },
    { startTime: '11:00', endTime: '11:30', mode: 'In-Person' },
    { startTime: '15:00', endTime: '15:30', mode: 'Online' },
    { startTime: '17:30', endTime: '18:00', mode: 'In-Person' },
  ];

  const createdSlots = [];
  for (const doc of doctorProfiles.filter((d) => d.isVerified)) {
    for (let dayOffset = 1; dayOffset <= 4; dayOffset++) {
      const dateStr = formatDateOffset(dayOffset);
      for (const tpl of slotTemplates) {
        if (!doc.availableModes.includes(tpl.mode)) continue;
        createdSlots.push({
          doctorId: doc._id,
          doctorUserId: doc.userId,
          doctorName: doc.name,
          clinicAffiliation: doc.clinicName,
          department: doc.department,
          date: dateStr,
          startTime: tpl.startTime,
          endTime: tpl.endTime,
          fee: doc.consultationFee,
          mode: tpl.mode,
          status: 'Available',
        });
      }
    }
  }
  const insertedSlots = await Slot.insertMany(createdSlots);

  // 6. Seed Historical Completed + Confirmed + Pending Appointments & Payments for Aggregation
  const seedAppointments = [
    {
      doc: doctorProfiles[0],
      patient: patients[0],
      date: formatDateOffset(-65),
      startTime: '10:00',
      endTime: '10:30',
      mode: 'Online',
      status: 'Completed',
      attendance: 'Present',
      paymentStatus: 'Paid',
      createdAt: monthsAgoDate(2, 10),
      symptoms: 'Occasional palpitations after evening walks and elevated morning BP readings.',
      medicalHistoryNotes: 'Family history of hypertension. Home monitor average 138/88.',
      consultationNotes: 'Reviewed 14-day BP log and ECG trace. Initiated lifestyle sodium reduction and low-dose beta-blocker trial.',
      prescription: {
        diagnosis: 'Stage 1 Essential Hypertension',
        medications: [
          { name: 'Bisoprolol 2.5mg', dosage: '1 tablet', frequency: 'Once daily (morning)', duration: '30 days' },
          { name: 'Omega-3 Fish Oil 1000mg', dosage: '1 capsule', frequency: 'After dinner', duration: '60 days' },
        ],
        advice: 'Monitor blood pressure twice daily, limit sodium under 2g/day, brisk walk 30 minutes 5x/week.',
        followUpDate: formatDateOffset(14),
        issuedAt: monthsAgoDate(2, 10),
      },
      rating: 5,
      reviewComment: 'Dr. Farhana explained every ECG finding calmly and gave a clear, practical heart care plan.',
    },
    {
      doc: doctorProfiles[0],
      patient: patients[1],
      date: formatDateOffset(-32),
      startTime: '15:00',
      endTime: '15:30',
      mode: 'In-Person',
      status: 'Completed',
      attendance: 'Present',
      paymentStatus: 'Paid',
      createdAt: monthsAgoDate(1, 14),
      symptoms: 'Routine preventive lipid panel review and mild chest tightness during exercise.',
      consultationNotes: 'Ordered treadmill stress test. Normal resting heart sounds and clear lung fields.',
      rating: 5,
      reviewComment: 'Thorough, punctual, and deeply reassuring specialist.',
    },
    {
      doc: doctorProfiles[1],
      patient: patients[1],
      date: formatDateOffset(-40),
      startTime: '11:00',
      endTime: '11:30',
      mode: 'Online',
      status: 'Completed',
      attendance: 'Present',
      paymentStatus: 'Paid',
      createdAt: monthsAgoDate(1, 8),
      symptoms: 'Recurring throbbing migraine with visual aura 3 times per month.',
      consultationNotes: 'Discussed sleep hygiene and trigger diary. Prescribed preventive low-dose regimen.',
      rating: 5,
      reviewComment: 'My migraine frequency dropped noticeably after following his protocol.',
    },
    {
      doc: doctorProfiles[2],
      patient: patients[1],
      date: formatDateOffset(-20),
      startTime: '09:30',
      endTime: '10:00',
      mode: 'Online',
      status: 'Completed',
      attendance: 'Present',
      paymentStatus: 'Paid',
      createdAt: monthsAgoDate(1, 22),
      symptoms: 'Pediatric seasonal cough and mild nocturnal wheezing.',
      consultationNotes: 'Normal growth curve. Provided inhaler spacer technique demonstration.',
      rating: 5,
      reviewComment: 'So patient with kids and gave clear instructions for nighttime care.',
    },
    {
      doc: doctorProfiles[3],
      patient: patients[0],
      date: formatDateOffset(-12),
      startTime: '15:00',
      endTime: '15:30',
      mode: 'Online',
      status: 'Completed',
      attendance: 'Present',
      paymentStatus: 'Paid',
      createdAt: monthsAgoDate(0, 6),
      symptoms: 'Dry itchy patches along elbows and forearms worsening in winter.',
      consultationNotes: 'Confirmed mild atopic eczema flare. Recommended fragrance-free ceramide barrier cream.',
      rating: 4,
      reviewComment: 'Clear treatment routine and quick follow-up notes.',
    },
    {
      doc: doctorProfiles[4],
      patient: patients[2],
      date: formatDateOffset(-8),
      startTime: '17:30',
      endTime: '18:00',
      mode: 'In-Person',
      status: 'Completed',
      attendance: 'Present',
      paymentStatus: 'Paid',
      createdAt: monthsAgoDate(0, 10),
      symptoms: 'Lower lumbar stiffness after long desk hours and mild leg tingling.',
      consultationNotes: 'No red-flag deficits. Recommended core strengthening physiotherapy for 4 weeks.',
      rating: 5,
      reviewComment: 'Great ergonomic guidance without rushing into unnecessary procedures.',
    },
    {
      doc: doctorProfiles[5],
      patient: patients[0],
      date: formatDateOffset(-5),
      startTime: '09:30',
      endTime: '10:00',
      mode: 'Online',
      status: 'Completed',
      attendance: 'Present',
      paymentStatus: 'Paid',
      createdAt: monthsAgoDate(0, 14),
      symptoms: 'Persistent afternoon fatigue and slightly elevated fasting blood sugar.',
      consultationNotes: 'Ordered HbA1c, TSH, and Vitamin D panels. Advised balanced low-GI meals.',
      rating: 5,
      reviewComment: 'Very attentive listening and holistic primary care advice.',
    },
    {
      doc: doctorProfiles[0],
      patient: patients[0],
      date: formatDateOffset(1),
      startTime: '09:30',
      endTime: '10:00',
      mode: 'Online',
      status: 'Confirmed',
      attendance: 'Unmarked',
      paymentStatus: 'Paid',
      useSlot: true,
      createdAt: new Date(),
      symptoms: 'Follow-up review of 30-day blood pressure log and medication tolerance.',
      medicalHistoryNotes: 'No side effects reported on Bisoprolol 2.5mg.',
    },
    {
      doc: doctorProfiles[5],
      patient: patients[0],
      date: formatDateOffset(2),
      startTime: '15:00',
      endTime: '15:30',
      mode: 'Online',
      status: 'Pending',
      attendance: 'Unmarked',
      paymentStatus: 'Unpaid',
      useSlot: true,
      createdAt: new Date(),
      symptoms: 'Review of Vitamin D and thyroid blood test results.',
    },
  ];

  let refCounter = 1001;
  for (const item of seedAppointments) {
    let slotId;
    if (item.useSlot) {
      const matchSlot = insertedSlots.find(
        (s) =>
          String(s.doctorId) === String(item.doc._id) &&
          s.date === item.date &&
          s.startTime === item.startTime &&
          s.status === 'Available'
      );
      if (matchSlot) {
        slotId = matchSlot._id;
        matchSlot.status = item.status === 'Confirmed' ? 'Booked' : 'Available';
        await matchSlot.save();
      }
    }
    if (!slotId) {
      const historicSlot = await Slot.create({
        doctorId: item.doc._id,
        doctorUserId: item.doc.userId,
        doctorName: item.doc.name,
        clinicAffiliation: item.doc.clinicName,
        department: item.doc.department,
        date: item.date,
        startTime: item.startTime,
        endTime: item.endTime,
        fee: item.doc.consultationFee,
        mode: item.mode,
        status: 'Booked',
      });
      slotId = historicSlot._id;
    }

    const bookingRef = `CS-${refCounter}`;
    const tranId = item.paymentStatus === 'Paid' ? `TXN-SSL-${refCounter}88` : '';
    refCounter += 1;

    const appointment = await Appointment.create({
      bookingRef,
      patientId: item.patient._id,
      patientName: item.patient.name,
      patientEmail: item.patient.email,
      patientPhone: item.patient.phone,
      doctorId: item.doc._id,
      doctorUserId: item.doc.userId,
      doctorName: item.doc.name,
      doctorRegistrationNumber: item.doc.registrationNumber,
      department: item.doc.department,
      clinicName: item.doc.clinicName,
      slotId,
      date: item.date,
      startTime: item.startTime,
      endTime: item.endTime,
      mode: item.mode,
      fee: item.doc.consultationFee,
      symptoms: item.symptoms,
      medicalHistoryNotes: item.medicalHistoryNotes || '',
      status: item.status,
      attendance: item.attendance,
      paymentStatus: item.paymentStatus,
      transactionId: tranId,
      paidAt: item.paymentStatus === 'Paid' ? item.createdAt : null,
      meetingLink: item.mode === 'Online' ? `https://meet.jit.si/CareSync-${bookingRef}` : '',
      prescription: item.prescription || undefined,
      consultationNotes: item.consultationNotes || '',
      rating: item.rating || null,
      reviewComment: item.reviewComment || '',
      reviewedAt: item.rating ? item.createdAt : null,
      createdAt: item.createdAt,
      updatedAt: item.createdAt,
    });

    if (item.paymentStatus === 'Paid') {
      await Payment.create({
        transactionId: tranId,
        bookingRef,
        appointmentId: appointment._id,
        patientId: item.patient._id,
        patientName: item.patient.name,
        patientEmail: item.patient.email,
        doctorId: item.doc._id,
        doctorUserId: item.doc.userId,
        doctorName: item.doc.name,
        department: item.doc.department,
        amount: item.doc.consultationFee,
        currency: 'BDT',
        gateway: 'SSLCommerz-Sandbox',
        status: 'Paid',
        valId: `VAL-${refCounter}CS`,
        cardType: refCounter % 2 === 0 ? 'VISA-SSL' : 'BKASH-SANDBOX',
        paidAt: item.createdAt,
        createdAt: item.createdAt,
        updatedAt: item.createdAt,
      });
    }
  }

  // 7. Support Tickets
  await SupportTicket.create([
    {
      ticketRef: 'SUP-2041',
      name: 'Nadia Karim',
      email: 'nadia.karim@example.com',
      subject: 'Invoice copy for corporate reimbursement',
      message: 'Could you confirm whether PDF consultation receipts include the doctor BMDC registration number?',
      priority: 'Normal',
      status: 'Resolved',
    },
  ]);

  console.log(
    `[Seed] Complete! Admin: ${admin.email} / Admin@1234 | Doctor: farhana.rahman@caresync.com / Doctor@1234 | Patient: patient@caresync.com / Patient@1234`
  );
  console.log(
    `[Seed] Created ${DEPARTMENTS_DATA.length} departments, ${doctorProfiles.length} doctors (1 pending approval), ${patients.length} patients, ${insertedSlots.length} upcoming slots, ${seedAppointments.length} appointments.`
  );

  if (closeConnection) {
    await disconnectDB();
  }
}

if (require.main === module) {
  runSeed()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('[Seed] Failed:', err);
      process.exit(1);
    });
}

module.exports = { runSeed };
