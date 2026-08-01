export default function KnowledgeHeader({ title, subtitle }) {
  return (
    <header className="mb-8">
      <h1
        className="text-2xl md:text-3xl font-semibold tracking-tight"
        style={{ color: "#003087" }}
      >
        {title}
      </h1>
      {subtitle && (
        <p className="mt-2 text-sm md:text-base" style={{ color: "#5b6473" }}>
          {subtitle}
        </p>
      )}
    </header>
  );
}
