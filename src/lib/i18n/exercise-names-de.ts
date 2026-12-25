// German display names for the shared standard catalog — only where a real,
// commonly-used German fitness term exists. Deliberately not exhaustive:
// calisthenics/gym jargon that German speakers use identically in English
// (Front Lever, Planche, Muscle Up, Dips, Hip Thrust, Skull Crushers, ...)
// is left as-is rather than forced into a literal translation nobody
// actually says. Keyed by the exact English name as stored in `exercises`
// (see scripts/seed.mjs) — never applied to a personal (user-owned)
// exercise, since those are user-authored in whatever language the user
// chose to name them.
export const EXERCISE_NAME_DE: Record<string, string> = {
  "Push-Ups": "Liegestütze",
  "Push-Ups (Deep, Parallettes)": "Liegestütze (Tief, Parallettes)",
  "Diamond Push-Ups": "Diamant-Liegestütze",
  "Pull-Ups": "Klimmzüge",
  "Chin-Ups": "Klimmzüge (Untergriff)",
  "Handstand Push-Ups": "Handstand-Liegestütze",
  "Pike Push-Ups": "Pike-Liegestütze",
  "Calf Raises": "Wadenheben",

  "Bench Press (Barbell)": "Bankdrücken (Langhantel)",
  "Incline Bench Press (Barbell)": "Schrägbankdrücken (Langhantel)",
  "Dumbbell Bench Press": "Bankdrücken (Kurzhantel)",
  "Chest Press (Machine)": "Brustpresse (Maschine)",
  "Cable Fly": "Fliegende am Kabelzug",
  "Overhead Press (Barbell)": "Schulterdrücken (Langhantel)",
  "Dumbbell Shoulder Press": "Schulterdrücken (Kurzhantel)",
  "Lateral Raises (Dumbbell)": "Seitheben (Kurzhantel)",
  "Tricep Pushdown (Cable)": "Trizepsdrücken (Kabelzug)",
  "Deadlift (Barbell)": "Kreuzheben (Langhantel)",
  "Barbell Row": "Langhantelrudern",
  "Seated Cable Row": "Rudern am Kabelzug (sitzend)",
  "Lat Pulldown": "Latzug",
  "T-Bar Row": "T-Bar-Rudern",
  "Bicep Curl (Barbell)": "Bizeps-Curls (Langhantel)",
  "Bicep Curl (Dumbbell)": "Bizeps-Curls (Kurzhantel)",
  "Hammer Curl (Dumbbell)": "Hammercurls (Kurzhantel)",
  "Back Squat (Barbell)": "Kniebeuge (Langhantel)",
  "Front Squat (Barbell)": "Frontkniebeuge (Langhantel)",
  "Romanian Deadlift (Barbell)": "Rumänisches Kreuzheben (Langhantel)",
  "Leg Press (Machine)": "Beinpresse (Maschine)",
  "Leg Extension (Machine)": "Beinstrecker (Maschine)",
  "Leg Curl (Machine)": "Beinbeuger (Maschine)",
  "Calf Raise (Machine)": "Wadenheben (Maschine)",
};
