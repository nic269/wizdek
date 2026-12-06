"use client";

import { useMonaco } from "@graphiql/react";
import { useEffect } from "react";
import {
  defineGraphqlEditorThemes,
  type EditorMode,
  GRAPHQL_EDITOR_THEMES,
} from "../lib/editor-themes";

/**
 * Defines the wizdek editor themes once Monaco has loaded, then applies the
 * one that matches the app's mode. GraphiQL switches between the two names
 * itself afterwards; this covers the first load, where GraphiQL can ask for
 * a theme before it exists.
 */
export function WizdekEditorTheme({ mode }: { mode: EditorMode }) {
  const monaco = useMonaco((state) => state.monaco);
  useEffect(() => {
    if (!monaco) {
      return;
    }
    defineGraphqlEditorThemes(monaco.editor);
    monaco.editor.setTheme(GRAPHQL_EDITOR_THEMES[mode]);
  }, [monaco, mode]);
  return null;
}
