export default function Verdict({ v }: { v: { call: string; summary: string } }) {
  return (
    <section className="verdict" aria-label="Final verdict">
      <p className="small muted">Final verdict</p>
      <h2>{v.call}</h2>
      <p>{v.summary}</p>
      <p className="small muted">Research only, not investment advice.</p>
    </section>
  );
}
