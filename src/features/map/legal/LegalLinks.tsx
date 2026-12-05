import * as Linking from "expo-linking";
import React, { Fragment } from "react";
import { Text } from "react-native";

import type { AppLanguage } from "../../../app/types";
import { LEGAL_LINK_LABEL, type LegalDocument } from "../../../i18n/legalCopy";
import { type, useUiTheme } from "../../../ui";
import { legalDocumentUrl } from "./legalDocuments";

// webapp/src/features/legal/LegalLinks.tsx: the legal documents as one quiet
// line of links, the same in every dialog. Links in a sentence keep the text's
// height, like the web, so they are exempt from the 48dp target.
export function LegalLinks({
  language,
  documents,
  lead,
}: {
  language: AppLanguage;
  documents: readonly LegalDocument[];
  lead?: string;
}) {
  const { colors } = useUiTheme();
  return (
    <Text style={[type.caption, { color: colors.textTertiary }]}>
      {lead ? `${lead} ` : null}
      {documents.map((document, index) => (
        <Fragment key={document}>
          {index > 0 ? " · " : null}
          <Text
            accessibilityRole="link"
            suppressHighlighting={false}
            onPress={() => void Linking.openURL(legalDocumentUrl(document, language)).catch(() => undefined)}
            style={{ color: colors.textSecondary, textDecorationLine: "underline" }}
          >
            {LEGAL_LINK_LABEL[language][document]}
          </Text>
        </Fragment>
      ))}
    </Text>
  );
}
