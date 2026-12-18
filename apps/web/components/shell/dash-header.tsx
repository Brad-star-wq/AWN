// Page header inside the shell: the page's own title line plus an optional
// right-hand slot (tabs, a primary action). The section name is already in the
// top bar, so this stays small. The old always-on Intake / Redeem buttons are
// gone — both are in the nav now.
export function DashHeader({
  title,
  sub,
  children,
}: {
  /** Kept so existing call sites compile; no longer rendered. */
  eyebrow?: string;
  title: string;
  sub?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="page-head">
      <div style={{ minWidth: 0 }}>
        <h1>{title}</h1>
        {sub ? <div className="sub">{sub}</div> : null}
      </div>
      {children ? <div style={{ marginLeft: 'auto', display: 'flex', gap: 8, flexWrap: 'wrap' }}>{children}</div> : null}
    </div>
  );
}
