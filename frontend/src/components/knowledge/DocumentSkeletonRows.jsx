export default function DocumentSkeletonRows({ count = 6 }) {
  return (
    <ul className="flex flex-col gap-3" aria-hidden>
      {Array.from({ length: count }).map((_, i) => (
        <li
          key={i}
          className="flex items-center gap-4 bg-white rounded-xl px-4 py-4 border"
          style={{ borderColor: "#eef1f6" }}
        >
          <div
            className="h-11 w-11 rounded-lg flex-shrink-0"
            style={{ backgroundColor: "#eef1f6" }}
          />
          <div className="flex-1 space-y-2">
            <div
              className="h-4 rounded w-2/3"
              style={{ backgroundColor: "#eef1f6" }}
            />
            <div
              className="h-3 rounded w-1/3"
              style={{ backgroundColor: "#eef1f6" }}
            />
          </div>
          <div
            className="h-9 w-20 rounded-lg flex-shrink-0"
            style={{ backgroundColor: "#eef1f6" }}
          />
        </li>
      ))}
    </ul>
  );
}
