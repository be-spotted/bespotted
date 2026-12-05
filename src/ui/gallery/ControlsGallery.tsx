import React, { useState } from "react";
import { View } from "react-native";

import type { UiGalleryCopy } from "../../i18n/uiGalleryCopy";
import { Button } from "../controls/Button";
import type { ButtonMode } from "../controls/buttonLook";
import { IconButton } from "../controls/IconButton";
import { Pill } from "../controls/Pill";
import { Switch } from "../controls/Switch";
import { TextField } from "../controls/TextField";
import { space } from "../tokens/webTokens";
import { GalleryRow, GallerySection } from "./GalleryScaffold";

const MODES: readonly ButtonMode[] = ["contained", "outlined", "text", "tonal"];

export function ControlsGallery({ copy }: { copy: UiGalleryCopy }) {
  const [name, setName] = useState("");
  const [about, setAbout] = useState("");
  const [push, setPush] = useState(true);
  const [anonymous, setAnonymous] = useState(false);
  const [event, setEvent] = useState(true);
  return (
    <>
      <GallerySection title={copy.sectionButtons}>
        {MODES.map((mode) => (
          <GalleryRow key={mode} label={mode}>
            <Button mode={mode} label={copy.publish} onPress={() => {}} />
            <Button mode={mode} label={copy.statePressed} previewState="pressed" />
            <Button mode={mode} label={copy.stateFocused} previewState="focused" />
            <Button mode={mode} label={copy.stateDisabled} disabled />
            <Button mode={mode} label={copy.stateLoading} loading />
            <Button mode={mode} label={copy.stateDanger} danger icon="delete-outline" />
          </GalleryRow>
        ))}
        <GalleryRow label={copy.rowVariants}>
          <Button mode="contained" label={copy.save} loading disabled />
          <Button mode="outlined" size="compact" label={copy.cancel} />
          <Button mode="outlined" size="pill" label={copy.follow} />
          <Button mode="outlined" size="pill" label={copy.editProfile} />
          <Button mode="text" icon="crosshairs-gps" label={copy.locate} />
          <Button mode="contained" danger label={copy.delete} previewState="pressed" />
        </GalleryRow>
      </GallerySection>

      <GallerySection title={copy.sectionIconButtons}>
        <GalleryRow>
          <IconButton icon="magnify" label={copy.search} onPress={() => {}} />
          <IconButton icon="magnify" label={copy.statePressed} previewState="pressed" />
          <IconButton icon="magnify" label={copy.stateFocused} previewState="focused" />
          <IconButton icon="magnify" label={copy.stateDisabled} disabled />
          <IconButton icon="magnify" label={copy.stateLoading} loading />
          <IconButton icon="bookmark" label={copy.stateSelected} tone="primary" pressed />
          <IconButton icon="dots-horizontal" label={copy.more} tone="variant" />
          <IconButton icon="delete-outline" label={copy.delete} tone="error" />
        </GalleryRow>
      </GallerySection>

      <GallerySection title={copy.sectionFields}>
        <View style={{ paddingHorizontal: space[4], gap: space[4] }}>
          <TextField label={copy.fieldName} value={name} onChange={setName} placeholder={copy.fieldNamePlaceholder} help={copy.fieldNameHelp} />
          <TextField label={copy.stateFocused} value={copy.personName} onChange={() => {}} previewFocused />
          <TextField label={copy.fieldName} value="O" onChange={() => {}} error={copy.fieldNameError} />
          <TextField label={copy.stateDisabled} value={copy.personName} onChange={() => {}} disabled />
          <TextField label={copy.fieldAbout} value={about} onChange={setAbout} placeholder={copy.fieldAboutPlaceholder} multiline rows={3} />
        </View>
      </GallerySection>

      <GallerySection title={copy.sectionSwitches}>
        <GalleryRow>
          <Switch checked={push} onChange={setPush} label={copy.switchPush} />
          <Switch checked={!push} onChange={(next) => setPush(!next)} label={copy.switchAnalytics} />
          <Switch checked onChange={() => {}} label={copy.stateDisabled} disabled />
          <Switch checked={false} onChange={() => {}} label={copy.stateDisabled} disabled />
          <Switch checked onChange={() => {}} label={copy.stateFocused} previewState="focused" />
        </GalleryRow>
      </GallerySection>

      <GallerySection title={copy.sectionPills}>
        <GalleryRow>
          <Pill label={copy.pillEvent} icon="calendar" selected={event} onPress={() => setEvent(!event)} />
          <Pill label={copy.pillLifetime} onPress={() => {}} />
          <Pill label={copy.pillAnonymous} selected={anonymous} onPress={() => setAnonymous(!anonymous)} />
          <Pill label={copy.pillPublic} inertReason={copy.pillInertReason} />
          <Pill label={copy.statePressed} previewState="pressed" />
          <Pill label={copy.stateFocused} previewState="focused" />
        </GalleryRow>
        <GalleryRow label={copy.rowMap}>
          <Pill surface="map" label={copy.feedNearby} selected onPress={() => {}} />
          <Pill surface="map" label={copy.feedEvents} onPress={() => {}} />
          <Pill surface="map" label={copy.feedFollowing} onPress={() => {}} />
        </GalleryRow>
      </GallerySection>
    </>
  );
}
