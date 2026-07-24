import { createContext, useState } from "react";
import IndianBankLogo from "./components/IndianBankLogo";

export const REFETCH_LOGO_EVENT = "refetch-logo";
export const LogoContext = createContext();

export function LogoProvider({ children }) {
  const [logo] = useState(<IndianBankLogo />);
  const [loginLogo] = useState(<IndianBankLogo />);
  const [isCustomLogo] = useState(false);

  return (
    <LogoContext.Provider
      value={{ logo, setLogo: () => {}, loginLogo, isCustomLogo }}
    >
      {children}
    </LogoContext.Provider>
  );
}
