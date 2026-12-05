import React from "react";
import { Text, View } from "react-native";

import type { AppLanguage } from "./types";
import { COPY } from "../i18n/copy";
import { Button, space, type, useUiTheme, type UiTheme } from "../ui";
import type { AnalyticsProperties } from "../lib/analytics";
import { useAnalytics } from "../lib/analytics";

type BoundaryProps = React.PropsWithChildren<{
  colors: UiTheme["colors"];
  language: AppLanguage;
  onError: (error: unknown, properties?: AnalyticsProperties) => void;
}>;

type BoundaryState = { failed: boolean };

const TEXT_MAX_WIDTH = 360;

class ErrorBoundary extends React.Component<BoundaryProps, BoundaryState> {
  state: BoundaryState = { failed: false };

  static getDerivedStateFromError(): BoundaryState {
    return { failed: true };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo) {
    this.props.onError(error, {
      error_surface: "react_render",
      component_depth: info.componentStack?.split("\n").length ?? 0,
    });
  }

  render() {
    if (!this.state.failed) return this.props.children;
    const { colors, language } = this.props;
    const t = COPY[language];
    return (
      <View
        accessibilityRole="alert"
        style={{
          flex: 1,
          alignItems: "center",
          justifyContent: "center",
          gap: space[4],
          padding: space[5],
          backgroundColor: colors.canvas,
        }}
      >
        <View style={{ gap: space[2], maxWidth: TEXT_MAX_WIDTH }}>
          <Text accessibilityRole="header" style={[type.title, { color: colors.textPrimary, textAlign: "center" }]}>
            {t.appErrorTitle}
          </Text>
          <Text style={[type.body, { color: colors.textSecondary, textAlign: "center" }]}>{t.appErrorBody}</Text>
        </View>
        <Button mode="contained" label={t.appErrorRetry} onPress={() => this.setState({ failed: false })} />
      </View>
    );
  }
}

export function AnalyticsErrorBoundary({
  children,
  language,
}: React.PropsWithChildren<{ language: AppLanguage }>) {
  const analytics = useAnalytics();
  const { colors } = useUiTheme();
  return <ErrorBoundary colors={colors} language={language} onError={analytics.captureError}>{children}</ErrorBoundary>;
}
