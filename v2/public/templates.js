// Shared activity templates. Field order also defines the display order.
const activityTemplates = {
  "Team training": [
    ["focus", "Training focus"],
    ["intensity", "Intensity", "Light", "Moderate", "High"],
    ["equipment", "Equipment"],
  ],
  "Individual training": [
    ["focus", "Individual skill goal"],
    ["intensity", "Intensity", "Light", "Moderate", "High"],
    ["equipment", "Equipment"],
  ],
  "Fitness test": [
    ["test", "Test protocol"],
    ["unit", "Measurement unit"],
    ["target", "Target result"],
    ["equipment", "Equipment"],
  ],
  "Technical session": [
    ["focus", "Technical skill"],
    ["drill", "Drills"],
    ["equipment", "Equipment"],
  ],
  "Tactical session": [
    ["focus", "Tactical objective"],
    ["drill", "Formation or scenario"],
  ],
  "Practice match": [
    ["opponent", "Opponent"],
    ["formatDetail", "Match format"],
    ["kit", "Kit"],
  ],
  "Official match": [
    ["opponent", "Opponent"],
    ["formatDetail", "Match format"],
    ["kit", "Kit"],
    ["arrival", "Arrival instructions"],
  ],
  Tournament: [
    ["organizer", "Organizer"],
    ["round", "Round"],
    ["registration", "Registration instructions"],
    ["kit", "Kit"],
  ],
  "Club trial": [
    ["club", "Club name"],
    ["eligibility", "Eligibility"],
    ["registration", "Registration instructions"],
    ["arrival", "Arrival instructions"],
  ],
  Recovery: [
    ["focus", "Recovery focus"],
    ["recovery", "Rest and recovery instructions"],
  ],
  Announcement: [["message", "Announcement details"]],
  "Parent meeting": [["agenda", "Meeting agenda"]],
  Class: [
    ["subject", "Subject"],
    ["topic", "Lesson topic"],
    ["objective", "Learning objective"],
  ],
  "Individual tuition": [
    ["subject", "Subject"],
    ["topic", "Lesson topic"],
    ["objective", "Learning objective"],
  ],
  Exam: [
    ["subject", "Subject"],
    ["syllabus", "Exam syllabus"],
    ["max", "Maximum marks"],
    ["instructions", "Exam instructions"],
  ],
  "Practice test": [
    ["subject", "Subject"],
    ["syllabus", "Topics covered"],
    ["max", "Maximum marks"],
  ],
  Homework: [
    ["subject", "Subject"],
    ["task", "Homework task"],
    ["deadline", "Submission instructions"],
  ],
  Assignment: [
    ["subject", "Subject"],
    ["task", "Assignment brief"],
    ["max", "Maximum marks"],
  ],
  Revision: [
    ["subject", "Subject"],
    ["topic", "Topics to revise"],
  ],
  "Doubt session": [
    ["subject", "Subject"],
    ["topic", "Questions to cover"],
  ],
  Circular: [["message", "Circular details"]],
  Holiday: [["reason", "Holiday details"]],
  Results: [
    ["subject", "Subject"],
    ["message", "Results summary"],
  ],
  "Learning plan": [
    ["subject", "Subject"],
    ["objective", "Learning goal"],
    ["task", "Practice plan"],
  ],
  "Trial lesson": [
    ["subject", "Subject"],
    ["objective", "Trial objective"],
  ],
};
globalThis.activityTemplates = activityTemplates;
