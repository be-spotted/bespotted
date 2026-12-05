export type ChoiceOption = { label: string; onPress: () => void };

export type ChoiceSheetState = {
  title: string;
  message?: string;
  options: ChoiceOption[];
};

export type OpenChoice = (choice: ChoiceSheetState) => void;
