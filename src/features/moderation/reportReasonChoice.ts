import { Alert } from "../../ui";
import type { OpenChoice } from "../map/view/useChoiceSheet";

// webapp useAccountController: the first step of the report dialog. The title
// names the choice ("Zgłoś wpis"), the reasons are rows, Cancel is the
// secondary; AlertHost draws it as the one Dialog.
export const reportReasonChoice =
  (cancelLabel: string): OpenChoice =>
  ({ title, options }) =>
    Alert.alert(title, undefined, [
      ...options.map((option) => ({ text: option.label, onPress: option.onPress })),
      { text: cancelLabel, style: "cancel" as const },
    ]);
