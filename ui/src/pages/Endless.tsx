import PhoneSoon from '../components/PhoneSoon';

export default function Endless() {
  return (
    <>
      <header className="page-head"><h1>Endless mode</h1></header>
      <section className="empty">
        <p className="soon-tag">Coming soon</p>
        <h3>A local AI model inside the desktop app</h3>
        <p>Fix your app on your own computer, with no usage limit.</p>
      </section>
      <PhoneSoon />
    </>
  );
}
