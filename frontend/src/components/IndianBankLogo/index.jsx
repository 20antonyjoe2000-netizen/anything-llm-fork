import IndianBankLogoImg from "@/media/logo/indian-bank-logo.png";

export default function IndianBankLogo({ className = "", style = {} }) {
  return (
    <img
      src={IndianBankLogoImg}
      alt="Indian Bank"
      className={`w-full h-full ${className}`}
      style={{ objectFit: "contain", objectPosition: "center top", ...style }}
    />
  );
}
