import { Fragment } from "react";

import type { AppLanguage } from "@shared/app/types";
import { legalDocumentUrl } from "@shared/features/map/legal/legalDocuments";
import { LEGAL_LINK_LABEL, type LegalDocument } from "@shared/i18n/legalCopy";

export type { LegalDocument };

// The legal documents as one quiet line of links, the same in every dialog.
export function LegalLinks({
  language,
  documents,
  lead,
}: {
  language: AppLanguage;
  documents: readonly LegalDocument[];
  lead?: string;
}) {
  return (
    <p className="dialog-legal">
      {lead ? <span>{lead} </span> : null}
      {documents.map((document, index) => (
        <Fragment key={document}>
          {index > 0 ? <span aria-hidden="true"> · </span> : null}
          <a
            href={legalDocumentUrl(document, language)}
            target="_blank"
            rel="noopener noreferrer"
          >
            {LEGAL_LINK_LABEL[language][document]}
          </a>
        </Fragment>
      ))}
    </p>
  );
}
