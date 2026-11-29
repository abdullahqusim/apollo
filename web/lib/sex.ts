/** Options for a patient's sex, in the order they are offered. */
export const SEXES = [
  { value: "male", label: "Male" },
  { value: "female", label: "Female" },
  { value: "other", label: "Other" },
  { value: "prefer_not_to_say", label: "Prefer not to say" },
] as const;

export type Sex = (typeof SEXES)[number]["value"];

export function sexLabel(sex: Sex): string {
  return SEXES.find((option) => option.value === sex)?.label ?? sex;
}
