import { Link } from 'react-router-dom';

/** The WrenchRookie logo and wordmark. */
export function BrandMark({ size = 32 }: { size?: number }) {
  return <img className="brand-logo" src="/logo.svg" alt="" width={size} height={size} />;
}

/** Pass `to` to make the logo a link (the sidebar sends it home to the Garage). */
export function Brand({ size = 32, to }: { size?: number; to?: string }) {
  const inner = (
    <>
      <BrandMark size={size} />
      <span className="brand-name">
        Wrench<span className="brand-accent">Rookie</span>
      </span>
    </>
  );
  if (to) {
    return (
      <Link to={to} className="brand brand-link" aria-label="WrenchRookie, go to Garage" title="Go to Garage">
        {inner}
      </Link>
    );
  }
  return <div className="brand">{inner}</div>;
}
