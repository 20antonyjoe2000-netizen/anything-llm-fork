import IndianBankLogoImg from "@/media/logo/indian-bank-logo.svg";

export default function IndianBankLogo({ className = "", style = {} }) {
  return (
    <img
      src={IndianBankLogoImg}
      alt="Indian Bank"
      className={`w-full h-auto ${className}`}
      style={{ objectFit: "contain", ...style }}
    />
  );
}
