import IndianBankLogo from "@/components/IndianBankLogo";

export default function CustomLogo() {
  return (
    <div className="flex flex-col gap-y-0.5 my-4">
      <p className="text-sm leading-6 font-semibold text-white">Brand Logo</p>
      <p className="text-xs text-white/60">
        The Indian Bank logo is displayed across the application.
      </p>
      <div className="mt-3 w-80">
        <IndianBankLogo />
      </div>
    </div>
  );
}
