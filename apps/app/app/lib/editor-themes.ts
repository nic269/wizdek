import type { editor } from "monaco-editor";

/*
 * The wizdek syntax colours for Monaco, in the app's dark and light themes.
 * Monaco needs hex, so these repeat the palette of the "Theme tokens" board:
 * keywords indigo, operation names violet, variables amber, types cyan,
 * strings green, numbers orange, punctuation and comments grey.
 */
interface SyntaxPalette {
  comment: string;
  delimiter: string;
  focus: string;
  hover: string;
  jsonKey: string;
  keyword: string;
  lineHighlight: string;
  lineNumber: string;
  name: string;
  number: string;
  selectedBackground: string;
  selectedForeground: string;
  selection: string;
  string: string;
  surface: string;
  text: string;
  type: string;
  variable: string;
  widget: string;
  widgetBorder: string;
}

const DARK: SyntaxPalette = {
  comment: "6b6b73",
  delimiter: "8a8a93",
  focus: "#7c83ff",
  hover: "#222226",
  jsonKey: "b8bcff",
  keyword: "9aa0ff",
  lineHighlight: "#18181b",
  lineNumber: "#6b6b73",
  name: "d9c7ff",
  number: "f5a97f",
  selectedBackground: "#26264a",
  selectedForeground: "#b8bcff",
  selection: "#7c83ff52",
  string: "8fd6a8",
  surface: "#141416",
  text: "e7e7ea",
  type: "6fd6de",
  variable: "f5c451",
  widget: "#1b1b1f",
  widgetBorder: "#2e2e33",
};

const LIGHT: SyntaxPalette = {
  comment: "8b8b93",
  delimiter: "71717a",
  focus: "#5b61e8",
  hover: "#f2f2f3",
  jsonKey: "3b40b0",
  keyword: "4c52d6",
  lineHighlight: "#f7f7f8",
  lineNumber: "#8b8b93",
  name: "6c3aa8",
  number: "b8521c",
  selectedBackground: "#ebecfe",
  selectedForeground: "#3b40b0",
  selection: "#dcdefb",
  string: "2b7a50",
  surface: "#ffffff",
  text: "18181b",
  type: "0b7480",
  variable: "a35c00",
  widget: "#ffffff",
  widgetBorder: "#e4e4e7",
};

export type EditorMode = "dark" | "light";

const PALETTES: Record<EditorMode, SyntaxPalette> = {
  dark: DARK,
  light: LIGHT,
};

/**
 * Builds a theme. `transparent` lets the page's own surface show behind the
 * text, for editors drawn inside a styled panel. `names` colours plain
 * identifiers, which in GraphQL are operation names but in TypeScript are
 * every variable, so code editors leave them in the text colour.
 */
const themeData = (
  mode: EditorMode,
  { names, transparent }: { names: boolean; transparent: boolean }
): editor.IStandaloneThemeData => {
  const p = PALETTES[mode];
  return {
    base: mode === "dark" ? "vs-dark" : "vs",
    colors: {
      "editor.background": transparent ? "#00000000" : p.surface,
      "editor.foreground": `#${p.text}`,
      "editor.lineHighlightBackground": p.lineHighlight,
      "editor.lineHighlightBorder": "#00000000",
      "editor.selectionBackground": p.selection,
      "editorBracketHighlight.foreground1": `#${p.variable}`,
      "editorBracketHighlight.foreground2": `#${p.name}`,
      "editorBracketHighlight.foreground3": `#${p.type}`,
      "editorCursor.foreground": `#${p.text}`,
      "editorLineNumber.foreground": p.lineNumber,
      "editorSuggestWidget.background": p.widget,
      "editorSuggestWidget.border": p.widgetBorder,
      "editorSuggestWidget.selectedBackground": p.selectedBackground,
      "editorSuggestWidget.selectedForeground": p.selectedForeground,
      "editorWidget.background": p.widget,
      "editorWidget.border": p.widgetBorder,
      focusBorder: p.focus,
      "list.highlightForeground": p.selectedForeground,
      "list.hoverBackground": p.hover,
      "scrollbar.shadow": "#00000000",
    },
    inherit: true,
    rules: [
      { foreground: p.text, token: "" },
      { foreground: p.keyword, token: "keyword" },
      { foreground: names ? p.name : p.text, token: "identifier" },
      { foreground: p.text, token: "key.identifier" },
      { foreground: p.variable, token: "argument.identifier.gql" },
      { foreground: p.variable, token: "variable" },
      { foreground: p.type, token: "type.identifier" },
      { foreground: p.string, token: "string" },
      { foreground: p.string, token: "regexp" },
      { foreground: p.number, token: "number" },
      { foreground: p.delimiter, token: "delimiter" },
      { fontStyle: "italic", foreground: p.comment, token: "comment" },
      { foreground: p.jsonKey, token: "string.key.json" },
      { foreground: p.string, token: "string.value.json" },
      { foreground: p.number, token: "number.json" },
      { foreground: p.keyword, token: "keyword.json" },
      { foreground: p.delimiter, token: "delimiter.bracket.json" },
    ],
  };
};

/** Theme names for the GraphQL console, keyed by app mode. */
export const GRAPHQL_EDITOR_THEMES: Record<EditorMode, string> = {
  dark: "wizdek-graphql-dark",
  light: "wizdek-graphql-light",
};

/** Theme names for code editors such as Functions, keyed by app mode. */
export const CODE_EDITOR_THEMES: Record<EditorMode, string> = {
  dark: "wizdek-code-dark",
  light: "wizdek-code-light",
};

interface ThemeRegistry {
  defineTheme: (name: string, data: editor.IStandaloneThemeData) => void;
}

/** Defines the GraphQL console themes on a Monaco instance. */
export const defineGraphqlEditorThemes = (monacoEditor: ThemeRegistry) => {
  for (const mode of ["dark", "light"] as const) {
    monacoEditor.defineTheme(
      GRAPHQL_EDITOR_THEMES[mode],
      themeData(mode, { names: true, transparent: true })
    );
  }
};

/** Defines the code editor themes on a Monaco instance. */
export const defineCodeEditorThemes = (monacoEditor: ThemeRegistry) => {
  for (const mode of ["dark", "light"] as const) {
    monacoEditor.defineTheme(
      CODE_EDITOR_THEMES[mode],
      themeData(mode, { names: false, transparent: false })
    );
  }
};
