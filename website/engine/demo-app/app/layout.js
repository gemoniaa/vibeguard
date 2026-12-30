export const metadata = {
  title: "InvoiceFlow (VibeGuard demo)",
  description: "Intentionally vulnerable demo app for VibeGuard",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", margin: 0, background: "#f6f7f9" }}>
        {children}
      </body>
    </html>
  );
}
