/** Bump this when the notice changes: everyone is asked to accept the new version once. */
export const PRIVACY_VERSION = "2026-12-03";

/** Replace with a real contact, for example an email address. */
export const PRIVACY_CONTACT = "the platform administrator";

export type PrivacySection = { heading: string; paragraphs: string[] };

export const PRIVACY_SECTIONS: PrivacySection[] = [
  {
    heading: "About this notice",
    paragraphs: ["RollCall Pro is a university attendance system. Your class representative and the platform administrator use it to record and review attendance."],
  },
  {
    heading: "What we collect",
    paragraphs: [
      "Your full name and matric number (class representatives give an official ID and an email address).",
      "Your class membership and attendance records: which sessions you attended, when you submitted, and your status.",
      "Your device location (latitude, longitude and accuracy) at the moment you submit attendance, and briefly while an open session is on screen so we can show your distance from the venue (those checks are not saved). For class., location is collected when they create or edit a session, as the class reference point.",
      "Logs of key actions, such as approvals, verifications and attendance changes.",
      "Students upload a profile photo so their class representative can recognise them when verifying their account.",
    ],
  },
  {
    heading: "Camera",
    paragraphs: ["The camera is used on your device to scan the attendance QR code, and nothing is recorded while scanning. If you choose to take your profile photo with the camera, only that one photo is uploaded."],
  },
  {
    heading: "Why we use it",
    paragraphs: ["To record attendance, check that you were at the class location, let class representatives review late submissions, produce attendance reports, and keep the service secure."],
  },
  {
    heading: "Who can see it",
    paragraphs: [
      "Your class representative sees your name, matric number, profile photo and attendance for their class. The platform administrator can see platform records and activity logs. Other students cannot see your information.",
      "We use Supabase (database and sign-in) and Vercel (hosting) to run the service.",
    ],
  },
  {
    heading: "How long we keep it",
    paragraphs: [
      "Location coordinates on attendance records are deleted automatically after 12 months. Activity logs are deleted after 24 months.",
      "Attendance records, your profile photo and your account are kept while you remain in the class, and can be deleted on request.",
    ],
  },
  {
    heading: "Your choices",
    paragraphs: [
      `You can ask to see, correct or delete your data by contacting ${PRIVACY_CONTACT}.`,
      "By agreeing, you confirm that you have read this notice. If you do not agree, please do not use the service.",
    ],
  },
];
