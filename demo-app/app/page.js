export default function Home() {
  const card = { background: "#fff", borderRadius: 12, padding: 24, boxShadow: "0 1px 3px rgba(0,0,0,.08)" };
  return (
    <main style={{ maxWidth: 720, margin: "60px auto", padding: "0 16px" }}>
      <div style={card}>
        <h1 style={{ marginTop: 0 }}>InvoiceFlow</h1>
        <p>Demo invoice + checkout SaaS used to test VibeGuard.</p>
        <ul>
          <li><code>PATCH /api/profile</code></li>
          <li><code>GET /api/invoices/:id</code></li>
          <li><code>POST /api/checkout</code></li>
        </ul>
        <p style={{ color: "#a33" }}>
          Warning: contains intentional vulnerabilities. Do not deploy publicly.
        </p>
      </div>
    </main>
  );
}
