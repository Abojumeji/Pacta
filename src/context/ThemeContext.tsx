import { createContext, useContext, useState, useEffect } from "react";
import type { ReactNode } from "react";

interface ThemeColors {
  bg: string;
  headerBg: string;
  navBg: string;
  text: string;
  textMuted: string;
  border: string;
  cardBg: string;
  inputBg: string;
  inputBorder: string;
}

interface ThemeContextType {
  darkMode: boolean;
  setDarkMode: (value: boolean) => void;
  colors: ThemeColors;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [darkMode, setDarkMode] = useState(() => {
    const saved = localStorage.getItem("darkMode");
    return saved ? JSON.parse(saved) : false;
  });

  useEffect(() => {
    localStorage.setItem("darkMode", JSON.stringify(darkMode));
  }, [darkMode]);

  const colors: ThemeColors = {
    bg: darkMode ? "#1a1a2e" : "#f5f5f5",
    headerBg: darkMode ? "#16213e" : "#fff",
    navBg: darkMode ? "#16213e" : "#fff",
    text: darkMode ? "#e5e5e5" : "#1a1a1a",
    textMuted: darkMode ? "#a0a0a0" : "#666",
    border: darkMode ? "#2a2a4a" : "#e5e5e5",
    cardBg: darkMode ? "#1f1f3a" : "#fff",
    inputBg: darkMode ? "#2a2a4a" : "#fff",
    inputBorder: darkMode ? "#3a3a5a" : "#ddd",
  };

  return (
    <ThemeContext.Provider value={{ darkMode, setDarkMode, colors }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error("useTheme must be used within a ThemeProvider");
  }
  return context;
}
