export type LangCode = 'en' | 'hi' | 'gu';

export const LANG_LABELS: Record<LangCode, string> = {
  en: 'English',
  hi: 'हिन्दी',
  gu: 'ગુજરાતી',
};

export const SPEECH_LOCALES: Record<LangCode, string> = {
  en: 'en-IN',
  hi: 'hi-IN',
  gu: 'gu-IN',
};

const DICT = {
  en: {
    morning: 'Morning',
    afternoon: 'Afternoon',
    night: 'Night',
    taken: 'Taken',
    missed: 'Missed',
    delayed: 'Delayed',
    upcoming: 'Upcoming',
    markTaken: 'Mark Taken',
    markDelayed: 'Delayed',
    markMissed: 'Missed',
    listenVoice: 'Listen',
    stopVoice: 'Stop',
    askCopilot: 'Ask Care Copilot',
    uploadRx: 'Upload Prescription',
    refillRequest: 'Request Refill',
    emergencyBanner:
      'Prototype notice: Demonstration data only. Not a clinically validated dispensing system. For emergencies, call local emergency services (108 / 112).',
    welcomeBack: 'Good to see you',
    nextDose: 'Next Medication',
    adherenceProgress: '7-Day Adherence',
    assignedStation: 'Assigned Dispensing Station',
    upcomingRefills: 'Upcoming Refills',
    voiceReminderTemplate: (med: string, dose: string, slot: string, food: string) =>
      `Reminder: Please take ${dose} of ${med} for your ${slot} dose, ${food.replace('_', ' ')}.`,
  },
  hi: {
    morning: 'सुबह',
    afternoon: 'दोपहर',
    night: 'रात',
    taken: 'ली गई',
    missed: 'छूट गई',
    delayed: 'देरी से',
    upcoming: 'आगामी',
    markTaken: 'ली गई चिन्हित करें',
    markDelayed: 'देरी से ली',
    markMissed: 'छूट गई',
    listenVoice: 'सुनें',
    stopVoice: 'रोकें',
    askCopilot: 'केयर कोपायलट से पूछें',
    uploadRx: 'पर्ची अपलोड करें',
    refillRequest: 'रिफिल अनुरोध',
    emergencyBanner:
      'प्रोटोटाइप सूचना: केवल प्रदर्शन हेतु काल्पनिक डेटा। आपातकाल में 108 / 112 पर कॉल करें।',
    welcomeBack: 'नमस्ते',
    nextDose: 'अगली दवा',
    adherenceProgress: '7-दिन की नियमितता',
    assignedStation: 'नज़दीकी दवा केंद्र',
    upcomingRefills: 'आने वाला रिफिल',
    voiceReminderTemplate: (med: string, dose: string, slot: string, food: string) =>
      `दवा का समय: कृपया अपनी ${slot} की खुराक में ${med} की ${dose} ${food === 'before_food' ? 'खाने से पहले' : 'खाने के बाद'} लें।`,
  },
  gu: {
    morning: 'સવાર',
    afternoon: 'બપોર',
    night: 'રાત્રે',
    taken: 'લીધેલ',
    missed: 'ચૂકી ગયેલ',
    delayed: 'મોડેથી',
    upcoming: 'આગામી',
    markTaken: 'લીધું નોંધો',
    markDelayed: 'મોડેથી લીધું',
    markMissed: 'ચૂકી ગયા',
    listenVoice: 'સાંભળો',
    stopVoice: 'બંધ કરો',
    askCopilot: 'કેર કોપાયલટને પૂછો',
    uploadRx: 'પ્રિસ્ક્રિપ્શન અપલોડ કરો',
    refillRequest: 'રિફિલ વિનંતી',
    emergencyBanner:
      'પ્રોટોટાઇપ સૂચના: માત્ર ડેમો માટે કાલ્પનિક માહિતી. તાત્કાલિક પરિસ્થિતિમાં 108 / 112 પર કૉલ કરો.',
    welcomeBack: 'નમસ્તે',
    nextDose: 'આગળની દવા',
    adherenceProgress: '7-દિવસની નિયમિતતા',
    assignedStation: 'નજીકનું દવા કેન્દ્ર',
    upcomingRefills: 'આગામી રિફિલ',
    voiceReminderTemplate: (med: string, dose: string, slot: string, food: string) =>
      `દવાનો સમય: કૃપા કરીને તમારી ${slot} ની ${med} ની ${dose} ${food === 'before_food' ? 'જમ્યા પહેલા' : 'જમ્યા પછી'} લો.`,
  },
};

export function t(lang: LangCode) {
  return DICT[lang] || DICT.en;
}

export function speakText(text: string, lang: LangCode) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = SPEECH_LOCALES[lang] || 'en-IN';
  utterance.rate = 0.9;
  window.speechSynthesis.speak(utterance);
}

export function stopSpeaking() {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  window.speechSynthesis.cancel();
}
