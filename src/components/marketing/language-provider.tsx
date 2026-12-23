"use client";

import React, { createContext, useContext, useState } from "react";
import { content } from "@/lib/i18n/content";

type Language = "en" | "cn";

interface LanguageContextType {
    language: Language;
    setLanguage: (lang: Language) => void;
    t: (typeof content)[Language];
}

const LanguageContext = createContext<LanguageContextType | undefined>(undefined);

export function LanguageProvider({ children }: { children: React.ReactNode }) {
    const [language, setLanguage] = useState<Language>(() => {
        if (typeof window === "undefined") {
            return "cn";
        }

        const savedLang = localStorage.getItem("sme-ai-lang") as Language | null;
        return savedLang === "en" || savedLang === "cn" ? savedLang : "cn";
    });

    const handleSetLanguage = (lang: Language) => {
        setLanguage(lang);
        localStorage.setItem("sme-ai-lang", lang);
    };

    return (
        <LanguageContext.Provider
            value={{
                language,
                setLanguage: handleSetLanguage,
                t: content[language],
            }}
        >
            {children}
        </LanguageContext.Provider>
    );
}

export function useLanguage() {
    const context = useContext(LanguageContext);
    if (context === undefined) {
        throw new Error("useLanguage must be used within a LanguageProvider");
    }
    return context;
}
