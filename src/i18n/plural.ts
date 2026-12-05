export type PluralForms = { one: string; few: string; many: string };

export function pluralForm(count: number, forms: PluralForms) {
  const abs = Math.abs(count);
  if (abs === 1) return forms.one;
  const lastDigit = abs % 10;
  const lastTwo = abs % 100;
  return lastDigit >= 2 && lastDigit <= 4 && (lastTwo < 12 || lastTwo > 14) ? forms.few : forms.many;
}

export const countLabel = (count: number, forms: PluralForms) =>
  `${count} ${pluralForm(count, forms)}`;

type PlaceCopy = { places: string; placesOne: string; placesFew: string };
type PeopleCopy = { people: string; peopleOne: string; peopleFew: string };

export const placesLabel = (count: number, t: PlaceCopy) =>
  countLabel(count, { one: t.placesOne, few: t.placesFew, many: t.places });

export const peopleLabel = (count: number, t: PeopleCopy) =>
  countLabel(count, { one: t.peopleOne, few: t.peopleFew, many: t.people });
