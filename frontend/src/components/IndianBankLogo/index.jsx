import IndianBankSymbol from "@/media/logo/indian-bank-symbol.svg";

export default function IndianBankLogo({ className = "", style = {} }) {
  return (
    <div
      className={`flex flex-col ${className}`}
      style={{ width: "100%", ...style }}
    >
      <div
        className="flex items-center justify-center gap-4 px-6 py-3"
        style={{ backgroundColor: "#1a3c8a" }}
      >
        <span
          className="text-white font-bold whitespace-nowrap"
          style={{ fontSize: "1.1rem", letterSpacing: "0.02em" }}
        >
          इंडियन बैंक
        </span>

        <img
          src={IndianBankSymbol}
          alt="Indian Bank Symbol"
          className="h-10 w-auto"
          style={{ filter: "brightness(0) invert(1)" }}
        />

        <span
          className="text-white font-bold whitespace-nowrap"
          style={{ fontSize: "1.2rem", letterSpacing: "0.02em" }}
        >
          Indian Bank
        </span>
      </div>

      <div className="w-full h-3" style={{ backgroundColor: "#ffd700" }} />
    </div>
  );
}
