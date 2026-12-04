/** The WrenchBuddy logo and wordmark. */
export function BrandMark({ size = 32 }: { size?: number }) {
  return <img className="brand-logo" src="/logo.svg" alt="" width={size} height={size} />;
}

export function Brand({ size = 32 }: { size?: number }) {
  return (
    <div className="brand">
      <BrandMark size={size} />
      <span className="brand-name">
        Wrench<span className="brand-accent">Buddy</span>
      </span>
    </div>
  );
}
