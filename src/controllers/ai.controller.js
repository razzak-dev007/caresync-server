const { GoogleGenAI } = require('@google/genai');
const env = require('../config/env');
const Department = require('../models/Department');
const DoctorProfile = require('../models/DoctorProfile');
const ApiError = require('../utils/apiError');
const asyncHandler = require('../utils/asyncHandler');

const TRIAGE_DISCLAIMER =
  'Medical Safety Disclaimer: CareSync AI provides initial informational triage guidance only and does NOT replace professional medical diagnosis, clinical examination, or emergency care. If you experience severe chest pain, breathing difficulty, sudden weakness, or heavy bleeding, call emergency services (999) immediately.';

const DEPARTMENT_KEYWORDS = [
  {
    department: 'Cardiology',
    urgency: 'High',
    keywords: [
      'chest pain',
      'chest tightness',
      'palpitation',
      'heart',
      'blood pressure',
      'hypertension',
      'bp',
      'shortness of breath',
      'cholesterol',
      'arrhythmia',
      'pulse',
    ],
  },
  {
    department: 'Neurology',
    urgency: 'Moderate',
    keywords: [
      'migraine',
      'headache',
      'vertigo',
      'dizzy',
      'dizziness',
      'seizure',
      'epilepsy',
      'numbness',
      'tingling',
      'stroke',
      'memory',
      'nerve',
      'tremor',
    ],
  },
  {
    department: 'Pediatrics',
    urgency: 'Moderate',
    keywords: [
      'child',
      'baby',
      'kid',
      'infant',
      'toddler',
      'newborn',
      'son',
      'daughter',
      'vaccination',
      'vaccine',
      'pediatric',
    ],
  },
  {
    department: 'Dermatology',
    urgency: 'Low',
    keywords: [
      'skin',
      'rash',
      'itch',
      'acne',
      'eczema',
      'psoriasis',
      'hair loss',
      'dandruff',
      'fungal',
      'allergy',
      'hives',
      'mole',
      'pimples',
    ],
  },
  {
    department: 'Orthopedics',
    urgency: 'Moderate',
    keywords: [
      'bone',
      'joint',
      'knee',
      'back pain',
      'spine',
      'shoulder',
      'fracture',
      'sprain',
      'arthritis',
      'ligament',
      'ankle',
      'neck pain',
      'stiffness',
    ],
  },
  {
    department: 'General Medicine',
    urgency: 'Low',
    keywords: [
      'fever',
      'cough',
      'cold',
      'flu',
      'fatigue',
      'tired',
      'diabetes',
      'thyroid',
      'stomach',
      'gastric',
      'digestion',
      'weakness',
      'infection',
    ],
  },
];

function detectFallbackDepartment(message) {
  const lower = message.toLowerCase();
  const isEmergency =
    /severe chest pain|can't breathe|cannot breathe|unconscious|stroke|heavy bleeding|heart attack|suicidal/.test(
      lower
    );

  let best = { department: 'General Medicine', urgency: 'Low', score: 0 };
  for (const entry of DEPARTMENT_KEYWORDS) {
    let score = 0;
    for (const kw of entry.keywords) {
      if (lower.includes(kw)) score += kw.includes(' ') ? 2 : 1;
    }
    if (score > best.score) {
      best = { department: entry.department, urgency: entry.urgency, score };
    }
  }

  return {
    department: best.department,
    urgencyLevel: isEmergency ? 'Emergency' : best.urgency,
  };
}

const triageChat = asyncHandler(async (req, res) => {
  const { message, history = [] } = req.body;
  if (!message || !String(message).trim()) {
    throw new ApiError(400, 'Please describe your symptoms or health question.', 'MESSAGE_REQUIRED');
  }

  const userMessage = String(message).trim().slice(0, 1500);

  const [departments, doctors] = await Promise.all([
    Department.find({ isActive: true }).select('name description commonConditions').lean(),
    DoctorProfile.find({
      isVerified: true,
      isSuspended: { $ne: true },
      verificationStatus: 'Approved',
    })
      .select('name department title degrees city clinicName consultationFee rating reviewCount avatar availableModes')
      .sort({ rating: -1 })
      .lean(),
  ]);

  const deptNames = departments.map((d) => d.name);
  const fallbackInfo = detectFallbackDepartment(userMessage);

  let aiReply = '';
  let recommendedDepartment = fallbackInfo.department;
  let urgencyLevel = fallbackInfo.urgencyLevel;
  let poweredBy = 'CareSync Clinical Triage Engine';

  if (env.geminiApiKey && !env.geminiApiKey.startsWith('your_')) {
    try {
      const ai = new GoogleGenAI({ apiKey: env.geminiApiKey });
      const doctorSummary = doctors
        .map(
          (d) =>
            `- ${d.name} (${d.department}, ${d.city}, Fee: ${d.consultationFee} BDT, Rating: ${d.rating}/5, Modes: ${d.availableModes.join('/')})`
        )
        .join('\n');

      const conversationContext = Array.isArray(history)
        ? history
            .slice(-6)
            .map((h) => `${h.role === 'assistant' ? 'Assistant' : 'Patient'}: ${String(h.content || '').slice(0, 400)}`)
            .join('\n')
        : '';

      const prompt = `You are CareSync AI Health Assistant, an empathetic clinical triage guide on a telehealth booking platform.
Available medical departments: ${deptNames.join(', ')}.
Verified doctors currently on the platform:
${doctorSummary}

Instructions:
1. Respond warmly, concisely, and clearly in plain paragraphs or short bullets (under 180 words).
2. Recommend the SINGLE most appropriate department from the available list (e.g., "Based on your symptoms, consulting a Cardiologist is recommended").
3. Highlight 1–2 relevant verified CareSync specialists if appropriate.
4. Provide safe general next-step guidance (hydration, symptom tracking, urgent red flags).
5. Never claim to diagnose or prescribe medication.
6. Return valid JSON ONLY with keys:
{
  "reply": "string",
  "recommendedDepartment": "exact name from available departments list",
  "urgencyLevel": "Low" | "Moderate" | "High" | "Emergency"
}

Recent conversation:
${conversationContext}

Patient message: ${userMessage}`;

      const response = await ai.models.generateContent({
        model: env.geminiModel,
        contents: prompt,
        config: { responseMimeType: 'application/json' },
      });

      const rawText = response.text || '';
      const parsed = JSON.parse(rawText);
      if (parsed && parsed.reply) {
        aiReply = parsed.reply;
        if (parsed.recommendedDepartment && deptNames.includes(parsed.recommendedDepartment)) {
          recommendedDepartment = parsed.recommendedDepartment;
        }
        if (['Low', 'Moderate', 'High', 'Emergency'].includes(parsed.urgencyLevel)) {
          urgencyLevel = parsed.urgencyLevel;
        }
        poweredBy = `Google Gemini (${env.geminiModel})`;
      }
    } catch (err) {
      console.warn('[AI] Gemini call failed, using clinical triage fallback:', err.message);
    }
  }

  const matchedDoctors = doctors
    .filter((d) => d.department.toLowerCase() === recommendedDepartment.toLowerCase())
    .slice(0, 3);

  const suggestedDoctors = matchedDoctors.length > 0 ? matchedDoctors : doctors.slice(0, 3);

  if (!aiReply) {
    const emergencyPrefix =
      urgencyLevel === 'Emergency'
        ? '⚠️ Your symptoms may indicate an urgent medical condition. Please seek immediate emergency medical attention or call **999** rather than waiting for an online slot.\n\n'
        : '';

    const docNames = suggestedDoctors.map((d) => `${d.name} (${d.city}, ৳${d.consultationFee})`).join(' or ');
    aiReply = `${emergencyPrefix}Based on the symptoms you described, consulting a **${recommendedDepartment}** specialist is recommended.

Helpful steps before your appointment:
• Note when your symptoms started, how often they occur, and any triggers or relieving factors.
• Keep a list of current medications, allergies, and any recent vital signs (temperature, blood pressure, or lab reports).
• Consider booking an **Online** video consultation for quick guidance or an **In-Person** visit if a physical exam is needed.

Available verified specialists you can book right now: ${docNames || 'browse our specialist directory below'}.`;
  }

  res.json({
    success: true,
    reply: aiReply,
    recommendedDepartment,
    urgencyLevel,
    recommendedDoctors: suggestedDoctors,
    disclaimer: TRIAGE_DISCLAIMER,
    poweredBy,
  });
});

module.exports = { triageChat };
