/** Fixed lists used on the visit page. */

/** Reasons for attendance offered as one-tap chips at intake. */
export const REASONS = [
  "Check-up",
  "Dental pain",
  "Facial pain",
  "Dental caries",
  "Failing restoration",
  "Tooth fracture",
  "Abscess",
  "Dental injury",
  "Gum disease",
  "Cleaning",
  "Missing teeth",
  "Denture",
  "Chewing",
  "Aesthetics",
];

/** The reason to suggest for each triage category, when nothing is picked yet. */
export const REASON_FOR_CATEGORY: Record<string, string> = {
  examinations: "Check-up",
  cleanings: "Cleaning",
  fillings: "Dental caries",
  root_canals: "Dental pain",
  dentures: "Denture",
  extractions: "Dental pain",
};

/** Dental health questions asked at intake, each with its answers. */
export const DENTAL_HEALTH: { question: string; answers: string[] }[] = [
  { question: "Brushing", answers: ["Twice a day or more", "Once a day", "Less than daily"] },
  { question: "Interdental cleaning", answers: ["Daily", "Sometimes", "Rarely", "Never"] },
  { question: "Fluoride toothpaste", answers: ["Yes", "No", "Not sure"] },
  {
    question: "Sugary food and drink",
    answers: ["Rarely", "A few times a week", "Daily", "Several times a day"],
  },
  { question: "Smoking", answers: ["Never", "Ex-smoker", "Current smoker"] },
  { question: "Alcohol", answers: ["None", "Within guidelines", "Above guidelines"] },
];

/** Supervising clinicians who can sign a visit off. Synthetic, like all the data. */
export const SUPERVISORS = [
  "Dr Hannah Okafor",
  "Dr Imran Siddiqui",
  "Mr Thomas Whitaker",
  "Dr Catherine Ellwood",
  "Dr Marek Nowicki",
];
