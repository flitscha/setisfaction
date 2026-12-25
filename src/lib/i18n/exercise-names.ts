import { useLocale, type Locale } from "./context";
import { EXERCISE_NAME_DE } from "./exercise-names-de";

// Reverse of EXERCISE_NAME_DE, built once — a translated German name back to its
// English original, for otherLanguageExerciseName below.
const EXERCISE_NAME_EN: Record<string, string> = Object.fromEntries(
  Object.entries(EXERCISE_NAME_DE).map(([en, de]) => [de, en]),
);

type NamedExercise = { name: string; userId: string | null };

// The name actually shown to this viewer — the German term when the
// exercise is standard, the app is in German, and a translation exists;
// the original name otherwise (including always, for a personal exercise).
export function translateExerciseName(exercise: NamedExercise, locale: Locale): string {
  if (exercise.userId !== null || locale !== "de") return exercise.name;
  return EXERCISE_NAME_DE[exercise.name] ?? exercise.name;
}

// The *other* language's name for this exercise, if one exists — used to
// widen a search that came up empty, so switching the app's language never
// hides an exercise you know by its other-language name. `exercise.name` is
// expected to already be the name as currently shown (i.e. already run
// through translateExerciseName with the same `locale`), not necessarily
// the raw English DB value — this looks it up in whichever direction
// matches that. Undefined when there's nothing more to try (a personal
// exercise, or a standard one with no distinct German term).
export function otherLanguageExerciseName(exercise: NamedExercise, locale: Locale): string | undefined {
  if (exercise.userId !== null) return undefined;
  return locale === "de" ? EXERCISE_NAME_EN[exercise.name] : EXERCISE_NAME_DE[exercise.name];
}

// Convenience for components: a function ref that stays stable in identity
// only insofar as `locale` does — fine here since nothing memoizes on it.
export function useExerciseName(): (exercise: NamedExercise) => string {
  const { locale } = useLocale();
  return (exercise) => translateExerciseName(exercise, locale);
}
