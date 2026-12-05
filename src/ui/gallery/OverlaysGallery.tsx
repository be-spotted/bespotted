import React, { useState } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { AppLanguage } from "../../app/types";
import type { UiGalleryCopy } from "../../i18n/uiGalleryCopy";
import { Button } from "../controls/Button";
import { ListRow } from "../lists/ListRow";
import { Alert } from "../overlays/alertQueue";
import { Dialog, DialogText } from "../overlays/Dialog";
import { Menu, useMenu } from "../overlays/Menu";
import { Sheet, SheetHeader } from "../overlays/Sheet";
import { ToastHost, type useToastQueue } from "../overlays/ToastHost";
import { space } from "../tokens/webTokens";
import { GalleryRow, GallerySection } from "./GalleryScaffold";

type OpenDialog = "choice" | "confirm" | null;

const DOCKED_PREVIEW_HEIGHT = 200;

export function OverlaysGallery({
  copy,
  onOpenSheet,
  showToast,
}: {
  copy: UiGalleryCopy;
  onOpenSheet: () => void;
  showToast: ReturnType<typeof useToastQueue>["show"];
}) {
  const [dialog, setDialog] = useState<OpenDialog>(null);
  const menu = useMenu();
  const previewToasts = [
    { id: 1, text: copy.toastCopied, tone: "info" as const },
    { id: 2, text: copy.toastFailed, tone: "error" as const, action: { label: copy.retry, onPress: () => {} } },
  ];
  const close = () => setDialog(null);
  return (
    <GallerySection title={copy.sectionOverlays}>
      <GalleryRow>
        <Button mode="outlined" size="pill" label={copy.openDialog} onPress={() => setDialog("choice")} />
        <Button mode="outlined" size="pill" label={copy.openConfirm} onPress={() => setDialog("confirm")} />
        <Button
          mode="outlined"
          size="pill"
          label={copy.openDestructive}
          onPress={() =>
            Alert.alert(copy.destructiveTitle, copy.destructiveBody, [
              { text: copy.cancel, style: "cancel" },
              { text: copy.delete, style: "destructive" },
            ])
          }
        />
        <Button
          mode="outlined"
          size="pill"
          label={copy.openAlertList}
          onPress={() =>
            Alert.alert(copy.reportTitle, undefined, [
              { text: copy.reportSpam },
              { text: copy.reportHarassment },
              { text: copy.reportOther },
              { text: copy.cancel, style: "cancel" },
            ])
          }
        />
        <View ref={menu.anchorRef} collapsable={false}>
          <Button mode="outlined" size="pill" label={copy.openMenu} onPress={menu.toggle} />
        </View>
        <Button mode="outlined" size="pill" label={copy.openToast} onPress={() => showToast(copy.toastCopied)} />
        <Button
          mode="outlined"
          size="pill"
          label={copy.openErrorToast}
          onPress={() => showToast(copy.toastFailed, { tone: "error", action: { label: copy.retry, onPress: () => {} } })}
        />
        <Button mode="outlined" size="pill" label={copy.openSheet} onPress={onOpenSheet} />
      </GalleryRow>

      <View style={{ gap: space[2], paddingHorizontal: space[4] }}>
        {previewToasts.map((item) => (
          <ToastHost key={item.id} items={[item]} onDone={() => {}} placement="inline" />
        ))}
      </View>

      <View style={{ height: DOCKED_PREVIEW_HEIGHT }}>
        <Dialog
          docked
          title={copy.dockedTitle}
          equalActions
          primary={{ label: copy.dialogAllow, onPress: () => {} }}
          secondary={{ label: copy.dialogDeny, onPress: () => {} }}
        >
          <DialogText>{copy.dialogBody}</DialogText>
        </Dialog>
      </View>

      {dialog === "choice" ? (
        <Dialog
          title={copy.dialogTitle}
          onClose={close}
          equalActions
          primary={{ label: copy.dialogAllow, onPress: close }}
          secondary={{ label: copy.dialogDeny, onPress: close }}
        >
          <DialogText>{copy.dialogBody}</DialogText>
        </Dialog>
      ) : null}
      {dialog === "confirm" ? (
        <Dialog
          title={copy.confirmTitle}
          onClose={close}
          primary={{ label: copy.confirmDiscard, onPress: close }}
          secondary={{ label: copy.cancel, onPress: close }}
        >
          <DialogText>{copy.confirmBody}</DialogText>
        </Dialog>
      ) : null}
      {menu.open ? (
        <Menu
          anchor={menu.anchorRef}
          label={copy.openMenu}
          onClose={menu.close}
          items={[
            { key: "edit", label: copy.menuEdit, icon: "pencil-outline", onPress: () => {} },
            { key: "report", label: copy.menuReport, icon: "alert-circle-outline", onPress: () => {} },
            { key: "block", label: copy.menuBlock, icon: "account-cancel-outline", tone: "danger", onPress: () => {} },
          ]}
        />
      ) : null}
    </GallerySection>
  );
}

export function GallerySheet({ copy, language, onClose }: { copy: UiGalleryCopy; language: AppLanguage; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <Sheet label={copy.notifications} modal>
      <View style={{ height: insets.top }} />
      <SheetHeader nav={{ kind: "back", language, onPress: onClose }} title={copy.notifications} subtitle={copy.notificationsNew} />
      <ListRow title={copy.personName} subtitle={copy.personDetail} onOpen={onClose} />
      <ListRow title={copy.placeName} subtitle={copy.placeLine} onOpen={onClose} />
    </Sheet>
  );
}
