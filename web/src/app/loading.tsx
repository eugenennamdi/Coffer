export default function Loading() {
  return (
    <div className="animate-pulse space-y-9">
      <div className="max-w-xl space-y-3">
        <div className="h-3.5 w-44 rounded-full bg-black/[0.06]" />
        <div className="h-11 w-4/5 rounded-xl bg-black/[0.07]" />
        <div className="h-4 w-full rounded-lg bg-black/[0.05]" />
      </div>
      <div className="grid grid-cols-1 gap-7 lg:grid-cols-12">
        <div className="h-72 rounded-[22px] bg-[#073B2D]/15 lg:col-span-5" />
        <div className="h-72 rounded-[20px] border border-black/[0.06] bg-white lg:col-span-7" />
      </div>
    </div>
  );
}
